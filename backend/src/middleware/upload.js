import multer from 'multer';
import { ApiError } from '../utils/ApiError.js';

const parser = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 5, fields: 30 },
  fileFilter: (_req, file, cb) =>
    ['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)
      ? cb(null, true)
      : cb(new ApiError(400, 'INVALID_IMAGE', 'Only JPEG, PNG or WebP images are allowed.')),
}).array('images', 5);

export const images = (req, res, next) =>
  parser(req, res, (err) => {
    if (!err) return next();
    if (err instanceof ApiError) return next(err);
    next(new ApiError(400, 'UPLOAD_REJECTED', err.code === 'LIMIT_FILE_SIZE' ? 'Each photo must be 5 MB or smaller.' : 'You can upload up to 5 photos.'));
  });
