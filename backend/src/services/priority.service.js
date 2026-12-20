import mongoose from 'mongoose';
import { Category, Complaint, getSettings } from '../models/index.js';

const t = mongoose.trusted;

/** Pure scoring function. Each factor contributes points and a human-readable reason. */
export function scorePriority({ safetyWeight, categoryName, supporters, ageDays, repeats, nearby, overdue }, thresholds) {
  const parts = [
    [safetyWeight * 4, `Public safety weight of “${categoryName}” is ${safetyWeight}/10`],
    [Math.min(supporters * 3, 21), `${supporters} resident${supporters === 1 ? '' : 's'} supporting (${supporters + 1} known to be affected)`],
    [Math.min(Math.floor(ageDays), 15), `Open for ${Math.floor(ageDays)} day${Math.floor(ageDays) === 1 ? '' : 's'}`],
    [Math.min(repeats * 4, 12), `${repeats} earlier report${repeats === 1 ? '' : 's'} of this category within 300 m in the last year`],
    [Math.min(nearby * 2, 12), `${nearby} other open complaint${nearby === 1 ? '' : 's'} within 1 km`],
    [overdue ? 10 : 0, 'Past its target resolution time'],
  ].filter(([points]) => points > 0);
  const score = Math.min(100, parts.reduce((sum, [p]) => sum + p, 0));
  const level = score >= thresholds.priorityCriticalScore ? 'CRITICAL' : score >= thresholds.priorityHighScore ? 'HIGH' : score >= 30 ? 'MEDIUM' : 'LOW';
  return { score, level, reasons: parts.map(([p, why]) => `${why} (+${p})`) };
}

const within = (c, meters) => t({ $geoWithin: { $centerSphere: [c.location.coordinates, meters / 6378100] } });

export async function recomputePriority(id) {
  const c = await Complaint.findById(id);
  if (!c) return null;
  const [category, settings, repeats, nearby] = await Promise.all([
    Category.findById(c.category),
    getSettings(),
    Complaint.countDocuments({ _id: t({ $ne: c._id }), category: c.category, status: t({ $nin: ['REJECTED', 'DUPLICATE'] }), createdAt: t({ $gte: new Date(Date.now() - 365 * 864e5), $lt: c.createdAt }), location: within(c, 300) }),
    Complaint.countDocuments({ _id: t({ $ne: c._id }), status: t({ $nin: ['RESOLVED', 'REJECTED', 'DUPLICATE', 'CLOSED'] }), location: within(c, 1000) }),
  ]);
  c.priority = scorePriority({
    safetyWeight: category?.safetyWeight ?? 3, categoryName: category?.name ?? 'Unknown',
    supporters: c.supporters.length, ageDays: (Date.now() - c.createdAt) / 864e5,
    repeats, nearby, overdue: Boolean(c.dueAt && c.dueAt < new Date()),
  }, settings);
  return c.save();
}
