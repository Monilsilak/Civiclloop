import mongoose from 'mongoose';
import { Area, Category, Complaint, ComplaintHistory } from '../models/index.js';
import { loadVisible, isStaff, serialize } from '../services/complaint.service.js';
import { findDuplicates } from '../services/duplicate.service.js';
import { removeImages, storeImages } from '../services/storage.service.js';
import { recomputePriority } from '../services/priority.service.js';
import { notifySafely } from '../services/notification.service.js';
import { ApiError } from '../utils/ApiError.js';
import { ok, pageMeta } from '../utils/response.js';

const t = mongoose.trusted;
export const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function buildFilter(q, user) {
  const filter = isStaff(user) ? {} : { isHidden: false };
  for (const k of ['status', 'category', 'area']) if (q[k]) filter[k] = q[k];
  if (q.mine === 'true') filter.reporter = user._id;
  if (q.from || q.to) filter.createdAt = t({ ...(q.from && { $gte: q.from }), ...(q.to && { $lte: q.to }) });
  if (q.search) {
    const rx = new RegExp(escapeRegex(q.search), 'i');
    filter.$or = [{ title: rx }, { address: rx }, { landmark: rx }];
  }
  return filter;
}

export async function lookups(_req, res) {
  const [categories, areas] = await Promise.all([
    Category.find({ isActive: true }).sort('name'),
    Area.find({ isActive: true }).sort('name'),
  ]);
  ok(res, {
    categories: categories.map((c) => ({ id: String(c._id), name: c.name, slug: c.slug, subcategories: c.subcategories })),
    areas: areas.map((a) => ({ id: String(a._id), name: a.name, city: a.city })),
  });
}

export async function list(req, res) {
  const { page, limit } = req.valid.query;
  const filter = buildFilter(req.valid.query, req.user);
  const [items, total] = await Promise.all([
    Complaint.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    Complaint.countDocuments(filter),
  ]);
  ok(res, items.map((c) => serialize(c, req.user)), { meta: pageMeta(page, limit, total) });
}

export async function get(req, res) {
  ok(res, serialize(await loadVisible(req.valid.params.id, req.user), req.user));
}

export async function duplicates(req, res) {
  ok(res, await findDuplicates(req.valid.body));
}

export async function create(req, res) {
  const { lng, lat, reportedPriority, idempotencyKey, ...body } = req.valid.body;
  const key = { reporter: req.user._id, idempotencyKey };
  // A retry of a request that already succeeded returns the original complaint.
  const existing = await Complaint.findOne(key);
  if (existing) return ok(res, serialize(existing, req.user));

  if (!req.files?.length) throw new ApiError(400, 'VALIDATION_ERROR', 'Add at least one photo of the problem.');
  const category = await Category.findOne({ _id: body.category, isActive: true });
  if (!category || !category.subcategories.includes(body.subcategory)) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Choose a valid category and subcategory.');
  }
  if (body.area && !(await Area.exists({ _id: body.area, isActive: true }))) {
    throw new ApiError(400, 'VALIDATION_ERROR', 'Choose a valid area.');
  }

  const images = await storeImages(req.files, body.title);
  let complaint;
  try {
    complaint = await Complaint.create({
      ...body, ...key, images,
      location: { type: 'Point', coordinates: [lng, lat] },
      priority: { level: reportedPriority, score: 0, reasons: ['Initial level selected by the reporter'] },
      dueAt: new Date(Date.now() + category.slaHours * 36e5),
      followers: [req.user._id],
    });
  } catch (err) {
    await removeImages(images);
    // Two retries raced each other: the unique index let only one through.
    const winner = err.code === 11000 && (await Complaint.findOne(key));
    if (winner) return ok(res, serialize(winner, req.user));
    throw err;
  }
  await ComplaintHistory.create({ complaint: complaint._id, toStatus: 'REPORTED', actor: req.user._id });
  complaint = (await recomputePriority(complaint._id).catch(() => null)) ?? complaint;
  await notifySafely({ recipients: [req.user._id], type: 'SUBMITTED', pref: 'statusChanges', complaint, message: `Your report “${complaint.title}” was received.` });
  ok(res, serialize(complaint, req.user), { status: 201 });
}

export async function update(req, res) {
  const c = await loadVisible(req.valid.params.id, req.user);
  if (String(c.reporter) !== String(req.user._id)) throw new ApiError(403, 'FORBIDDEN', 'You can only edit your own complaints.');
  const updated = await Complaint.findOneAndUpdate({ _id: c._id, status: 'REPORTED' }, { $set: req.valid.body }, { new: true, runValidators: true });
  if (!updated) throw new ApiError(409, 'NOT_EDITABLE', 'This complaint is already being processed and can no longer be edited.');
  ok(res, serialize(updated, req.user));
}

/** Support and follow share one implementation; $addToSet makes repeated votes impossible. */
const membership = (field, add) => async (req, res) => {
  const c = await loadVisible(req.valid.params.id, req.user);
  if (field === 'supporters' && String(c.reporter) === String(req.user._id)) {
    throw new ApiError(409, 'OWN_COMPLAINT', 'You reported this problem, so you are already counted.');
  }
  let updated = await Complaint.findByIdAndUpdate(c._id, { [add ? '$addToSet' : '$pull']: { [field]: req.user._id } }, { new: true });
  if (field === 'supporters') updated = (await recomputePriority(c._id).catch(() => null)) ?? updated;
  ok(res, serialize(updated, req.user));
};

export const support = membership('supporters', true);
export const unsupport = membership('supporters', false);
export const follow = membership('followers', true);
export const unfollow = membership('followers', false);
