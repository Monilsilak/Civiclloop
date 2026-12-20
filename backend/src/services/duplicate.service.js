import mongoose from 'mongoose';
import { Complaint } from '../models/index.js';

export const CLOSED_STATUSES = ['RESOLVED', 'REJECTED', 'DUPLICATE', 'CLOSED'];
const RADIUS_M = 300;
const WINDOW_DAYS = 90;
const EARTH_RADIUS_M = 6378100;
const STOP = new Set(['the', 'and', 'for', 'near', 'with', 'this', 'that', 'from', 'has', 'have', 'been', 'are', 'was', 'our', 'not']);

export function tokens(text) {
  return new Set(text.toLowerCase().normalize('NFKC').split(/[^\p{L}\p{M}\p{N}]+/u).filter((w) => w.length > 2 && !STOP.has(w)));
}

/** Jaccard similarity of the two texts' word sets, 0..1. */
export function similarity(a, b) {
  const x = tokens(a);
  const y = tokens(b);
  if (!x.size || !y.size) return 0;
  let shared = 0;
  for (const w of x) if (y.has(w)) shared++;
  return shared / (x.size + y.size - shared);
}

export function distanceMeters([lng1, lat1], [lng2, lat2]) {
  const rad = (d) => (d * Math.PI) / 180;
  const h = Math.sin(rad(lat2 - lat1) / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h));
}

/**
 * Candidates must share the category, be open, recent and nearby. They are then ranked by
 * distance (50%) and text similarity (50%). Nothing is merged automatically.
 */
export async function findDuplicates({ category, lng, lat, title, description }) {
  const t = mongoose.trusted;
  const candidates = await Complaint.find({
    category,
    isHidden: false,
    status: t({ $nin: CLOSED_STATUSES }),
    createdAt: t({ $gte: new Date(Date.now() - WINDOW_DAYS * 864e5) }),
    location: t({ $geoWithin: { $centerSphere: [[lng, lat], RADIUS_M / EARTH_RADIUS_M] } }),
  }).limit(50);

  return candidates
    .map((c) => {
      const distance = distanceMeters([lng, lat], c.location.coordinates);
      const text = similarity(`${title} ${description}`, `${c.title} ${c.description}`);
      return {
        id: String(c._id), title: c.title, status: c.status, address: c.address,
        supporters: c.supporters.length,
        distanceMeters: Math.round(distance),
        score: Math.round((0.5 * (1 - distance / RADIUS_M) + 0.5 * text) * 100),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
}
