import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { ApiError } from '../utils/ApiError.js';

/** Decodes and re-encodes the image: rejects disguised files and strips EXIF (including GPS). */
async function sanitizeImage(buffer) {
  try {
    const img = sharp(buffer, { limitInputPixels: 40_000_000 });
    const { format } = await img.metadata();
    if (!['jpeg', 'png', 'webp'].includes(format)) throw new Error('unsupported');
    return await img.rotate().resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 80 }).toBuffer();
  } catch {
    throw new ApiError(400, 'INVALID_IMAGE', 'One of the files is not a valid JPEG, PNG or WebP image.');
  }
}

const cloudinarySignature = (params) =>
  crypto.createHash('sha1')
    .update(Object.keys(params).sort().map((k) => `${k}=${params[k]}`).join('&') + env.CLOUDINARY_API_SECRET)
    .digest('hex');

async function cloudinary(action, params, file) {
  const signed = { ...params, timestamp: Math.floor(Date.now() / 1000) };
  const form = new FormData();
  for (const [k, v] of Object.entries(signed)) form.append(k, String(v));
  form.append('api_key', env.CLOUDINARY_API_KEY);
  form.append('signature', cloudinarySignature(signed));
  if (file) form.append('file', new Blob([file], { type: 'image/webp' }), 'upload.webp');
  const res = await fetch(`https://api.cloudinary.com/v1_1/${env.CLOUDINARY_CLOUD_NAME}/image/${action}`, {
    method: 'POST', body: form, signal: AbortSignal.timeout(20000),
  });
  if (!res.ok) throw new Error(`Cloudinary ${action} failed with ${res.status}`);
  return res.json();
}

const drivers = {
  local: {
    async put(buffer) {
      const key = `${crypto.randomUUID()}.webp`;
      await fs.mkdir(env.UPLOAD_DIR, { recursive: true });
      await fs.writeFile(path.join(env.UPLOAD_DIR, key), buffer);
      return { storageKey: key, url: `${env.PUBLIC_API_URL.replace(/\/$/, '')}/uploads/${key}` };
    },
    remove: (key) => fs.unlink(path.join(env.UPLOAD_DIR, path.basename(key))),
  },
  cloudinary: {
    async put(buffer) {
      const out = await cloudinary('upload', { folder: 'civicloop' }, buffer);
      return { storageKey: out.public_id, url: out.secure_url };
    },
    remove: (key) => cloudinary('destroy', { public_id: key }),
  },
};

export async function removeImages(images = []) {
  await Promise.all(images.map((i) =>
    drivers[env.STORAGE_DRIVER].remove(i.storageKey).catch((e) => logger.warn({ err: e.message }, 'Could not remove image'))));
}

export async function storeImages(files = [], alt = '') {
  // Validate every file before storing any of them.
  const clean = await Promise.all(files.map((f) => sanitizeImage(f.buffer)));
  const stored = [];
  try {
    for (const [i, buf] of clean.entries()) {
      stored.push({ ...(await drivers[env.STORAGE_DRIVER].put(buf)), alt: `${alt} (photo ${i + 1})` });
    }
  } catch (err) {
    await removeImages(stored);
    logger.error({ err: err.message }, 'Image storage failed');
    throw new ApiError(502, 'UPLOAD_FAILED', 'Photos could not be saved right now. Please try again.');
  }
  return stored;
}
