import mongoose from 'mongoose';
import { Area, Assignment, Category, Complaint, ComplaintHistory, User, Verification } from '../models/index.js';

const t = mongoose.trusted;
const DONE = ['RESOLVED', 'CLOSED'];
const NOT_OPEN = [...DONE, 'REJECTED', 'DUPLICATE'];
const pct = (part, whole) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);

/**
 * Area health, 0-100. Starts at 100 and subtracts five published penalties.
 * Fewer than 5 complaints is too little evidence to score.
 */
export function healthScore({ total, unresolved, overdue, avgResolutionDays, reopened, resolved, verified }) {
  if (total < 5) return { score: null, factors: [] };
  const factors = [
    ['Unresolved complaints', (unresolved / total) * 35, 35],
    ['Overdue complaints', (overdue / total) * 25, 25],
    ['Resolution time', (Math.min(avgResolutionDays ?? 0, 30) / 30) * 15, 15],
    ['Reopened complaints', (reopened / total) * 15, 15],
    ['Unverified resolutions', resolved ? (1 - verified / resolved) * 10 : 0, 10],
  ].map(([name, penalty, max]) => ({ name, penalty: Math.round(penalty), max }));
  return { score: Math.max(0, 100 - factors.reduce((s, f) => s + f.penalty, 0)), factors };
}

function measure(complaints, reopenedIds, verifiedIds, now) {
  const resolved = complaints.filter((c) => DONE.includes(c.status) && c.resolvedAt);
  const open = complaints.filter((c) => !NOT_OPEN.includes(c.status));
  const hours = resolved.map((c) => (c.resolvedAt - c.createdAt) / 36e5);
  const avgHours = hours.length ? hours.reduce((a, b) => a + b, 0) / hours.length : null;
  return {
    total: complaints.length,
    unresolved: open.length,
    resolved: resolved.length,
    overdue: open.filter((c) => c.dueAt && c.dueAt < now).length,
    reopened: complaints.filter((c) => reopenedIds.has(String(c._id))).length,
    verified: resolved.filter((c) => verifiedIds.has(String(c._id))).length,
    avgResolutionDays: avgHours === null ? null : Math.round((avgHours / 24) * 10) / 10,
  };
}

/** Locations (about 110 m grid cells) with 3 or more reports in the same category. */
export function findHotspots(complaints, categoryName) {
  const cells = new Map();
  for (const c of complaints) {
    if (['REJECTED', 'DUPLICATE'].includes(c.status)) continue;
    const [lng, lat] = c.location.coordinates.map((n) => Math.round(n * 1000) / 1000);
    const key = `${lat}|${lng}|${c.category}`;
    const cell = cells.get(key) ?? { lat, lng, category: categoryName(c.category), count: 0, first: c.createdAt, last: c.createdAt };
    cell.count++;
    if (c.createdAt < cell.first) cell.first = c.createdAt;
    if (c.createdAt > cell.last) cell.last = c.createdAt;
    cells.set(key, cell);
  }
  return [...cells.values()].filter((c) => c.count >= 3).sort((a, b) => b.count - a.count).slice(0, 20);
}

export async function buildReport({ from, to, includeDemo = false, areaScope = null }) {
  const filter = { isHidden: false };
  if (!includeDemo) filter.isDemo = t({ $ne: true });
  if (from || to) filter.createdAt = t({ ...(from && { $gte: from }), ...(to && { $lte: to }) });
  if (areaScope) filter.$and = [{ $or: [{ area: null }, { area: t({ $in: areaScope }) }] }];

  const complaints = await Complaint.find(filter)
    .select('category area status location createdAt resolvedAt dueAt')
    .sort({ createdAt: -1 }).limit(50000).lean();
  const ids = complaints.map((c) => c._id);
  const [categories, areas, reopened, verified] = await Promise.all([
    Category.find().lean(),
    Area.find().lean(),
    ComplaintHistory.find({ complaint: t({ $in: ids }), toStatus: 'REOPENED' }).distinct('complaint'),
    Verification.find({ complaint: t({ $in: ids }), decision: 'CONFIRM' }).distinct('complaint'),
  ]);
  const reopenedIds = new Set(reopened.map(String));
  const verifiedIds = new Set(verified.map(String));
  const now = new Date();
  const name = (list, id, fallback) => list.find((x) => String(x._id) === String(id))?.name ?? fallback;
  const groupBy = (keyOf) => {
    const g = new Map();
    for (const c of complaints) {
      const k = keyOf(c);
      if (!g.has(k)) g.set(k, []);
      g.get(k).push(c);
    }
    return [...g];
  };
  const totals = measure(complaints, reopenedIds, verifiedIds, now);
  return {
    includesDemoData: includeDemo,
    ...totals,
    reopenedRate: pct(totals.reopened, totals.total),
    verificationRate: pct(totals.verified, totals.resolved),
    byCategory: groupBy((c) => name(categories, c.category, 'Unknown')).map(([label, list]) => ({ label, count: list.length })),
    byMonth: groupBy((c) => c.createdAt.toISOString().slice(0, 7)).map(([label, list]) => ({ label, count: list.length })).sort((a, b) => a.label.localeCompare(b.label)),
    byArea: groupBy((c) => name(areas, c.area, 'No area set')).map(([label, list]) => {
      const m = measure(list, reopenedIds, verifiedIds, now);
      return { label, count: list.length, ...m, health: healthScore(m) };
    }),
    hotspots: findHotspots(complaints, (id) => name(categories, id, 'Unknown')),
  };
}

export async function workerStats() {
  const rows = await Assignment.aggregate([{ $group: { _id: { worker: '$worker', status: '$status' }, n: { $sum: 1 } } }]);
  const workers = await User.find({ _id: t({ $in: rows.map((r) => r._id.worker) }) }).select('name');
  const out = new Map(workers.map((w) => [String(w._id), { name: w.name, PENDING: 0, ACCEPTED: 0, COMPLETED: 0, REJECTED: 0, CANCELLED: 0 }]));
  for (const r of rows) {
    const w = out.get(String(r._id.worker));
    if (w) w[r._id.status] = r.n;
  }
  return [...out.values()];
}

// Spreadsheet apps execute cells that start with = + - @, so those are prefixed.
export function csvCell(value) {
  let s = value == null ? '' : value instanceof Date ? value.toISOString() : String(value);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replaceAll('"', '""')}"`;
}
