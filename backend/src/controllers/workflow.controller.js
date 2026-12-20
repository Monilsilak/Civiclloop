import mongoose from 'mongoose';
import { Area, Assignment, Category, Complaint, ComplaintHistory, Department, User, Verification } from '../models/index.js';
import { isStaff, loadVisible, serialize } from '../services/complaint.service.js';
import * as life from '../services/lifecycle.service.js';
import { notifySafely } from '../services/notification.service.js';
import { removeImages, storeImages } from '../services/storage.service.js';
import { audit } from '../services/audit.service.js';
import { ROLES } from '../utils/constants.js';
import { ApiError } from '../utils/ApiError.js';
import { ok, pageMeta } from '../utils/response.js';
import { buildFilter } from './complaint.controller.js';

const t = mongoose.trusted;

export async function changeStatus(req, res) {
  const c = await loadVisible(req.valid.params.id, req.user);
  const updated = await life.staffTransition(req.user, c, req.valid.body);
  await audit(req, 'complaint.status_changed', 'Complaint', c._id, { from: c.status, to: updated.status });
  ok(res, serialize(updated, req.user));
}

export async function assign(req, res) {
  const c = await loadVisible(req.valid.params.id, req.user);
  const a = await life.assign(req.user, c, req.valid.body);
  await audit(req, 'complaint.assigned', 'Complaint', c._id);
  ok(res, { id: String(a._id) }, { status: 201 });
}

export async function assignmentOptions(_req, res) {
  const [workers, departments] = await Promise.all([
    User.find({ role: ROLES.FIELD_WORKER, isActive: true }).sort('name'),
    Department.find({ isActive: true }).sort('name'),
  ]);
  ok(res, {
    workers: workers.map((w) => ({ id: String(w._id), name: w.name })),
    departments: departments.map((d) => ({ id: String(d._id), name: d.name })),
  });
}

export async function queue(req, res) {
  const { page, limit } = req.valid.query;
  const filter = buildFilter(req.valid.query, req.user);
  if (req.user.role === ROLES.COMMUNITY_MANAGER) {
    const areas = await Area.find({ managers: req.user._id }).distinct('_id');
    filter.$and = [{ $or: [{ area: null }, { area: t({ $in: areas }) }] }];
  }
  if (req.valid.query.overdue === 'true') {
    filter.dueAt = t({ $lt: new Date() });
    if (!filter.status) filter.status = t({ $nin: ['RESOLVED', 'REJECTED', 'DUPLICATE', 'CLOSED'] });
  }
  const [items, total] = await Promise.all([
    Complaint.find(filter).sort({ dueAt: 1, _id: 1 }).skip((page - 1) * limit).limit(limit),
    Complaint.countDocuments(filter),
  ]);
  ok(res, items.map((c) => serialize(c, req.user)), { meta: pageMeta(page, limit, total) });
}

export async function verify(req, res) {
  const c = await loadVisible(req.valid.params.id, req.user);
  ok(res, serialize(await life.verify(req.user, c, req.valid.body), req.user));
}

export async function requestReopen(req, res) {
  const c = await loadVisible(req.valid.params.id, req.user);
  if (String(c.reporter) !== String(req.user._id)) throw new ApiError(403, 'FORBIDDEN', 'Only the person who reported this can request reopening.');
  if (c.status !== 'RESOLVED') throw new ApiError(409, 'INVALID_TRANSITION', 'Only a resolved complaint can be reopened.');
  ok(res, serialize(await life.transition(c._id, 'RESOLVED', 'REOPENED', req.user._id, req.valid.body.reason), req.user));
}

const photos = (list) => list.map(({ url, alt }) => ({ url, alt }));

export async function timeline(req, res) {
  const c = await loadVisible(req.valid.params.id, req.user);
  const [history, assignments, verifications] = await Promise.all([
    ComplaintHistory.find({ complaint: c._id }).sort('createdAt').populate('actor', 'role'),
    Assignment.find({ complaint: c._id }).sort('createdAt').populate('worker', 'name'),
    Verification.find({ complaint: c._id }).sort('createdAt'),
  ]);
  const staff = isStaff(req.user);
  const events = [
    ...history.map((h) => ({ kind: 'status', at: h.createdAt, from: h.fromStatus, to: h.toStatus, by: h.actor?.role ?? 'system', text: h.explanation })),
    ...assignments.flatMap((a) => {
      const inside = staff || String(a.worker?._id) === String(req.user._id);
      return [
        ...(inside ? a.notes.map((n) => ({ kind: 'note', at: n.at, text: n.body })) : []),
        ...(a.beforeImages.length ? [{ kind: 'before', at: a.updatedAt, images: photos(a.beforeImages) }] : []),
        ...(a.completedAt ? [{ kind: 'resolution', at: a.completedAt, text: a.resolutionDescription, worker: a.worker?.name, images: photos(a.afterImages) }] : []),
      ];
    }),
    ...verifications.map((v) => ({ kind: 'verification', at: v.createdAt, decision: v.decision, text: v.comment })),
  ].sort((a, b) => a.at - b.at);

  let actions = [];
  if (await life.canManage(req.user, c)) actions = life.TRANSITIONS[c.status].filter((s) => !['IN_PROGRESS', 'RESOLUTION_SUBMITTED'].includes(s) && !(c.status === 'ASSIGNED' && s === 'APPROVED'));
  ok(res, { events, staffActions: actions });
}

// ----- Field worker -----

async function ownAssignment(req, statuses) {
  const a = await Assignment.findOne({ _id: req.valid.params.id, worker: req.user._id });
  if (!a) throw new ApiError(404, 'NOT_FOUND', 'Assignment not found.');
  if (!statuses.includes(a.status)) throw new ApiError(409, 'INVALID_TRANSITION', `This assignment is ${a.status.toLowerCase()}.`);
  return a;
}

export async function myAssignments(req, res) {
  const { page, limit, history } = req.valid.query;
  const filter = { worker: req.user._id, status: t({ $in: history === 'true' ? ['REJECTED', 'COMPLETED', 'CANCELLED'] : ['PENDING', 'ACCEPTED'] }) };
  const [items, total] = await Promise.all([
    Assignment.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).populate('complaint'),
    Assignment.countDocuments(filter),
  ]);
  ok(res, items.filter((a) => a.complaint).map((a) => ({
    id: String(a._id), status: a.status, createdAt: a.createdAt, completedAt: a.completedAt,
    rejectionReason: a.rejectionReason, complaint: serialize(a.complaint, req.user),
  })), { meta: pageMeta(page, limit, total) });
}

export async function respond(req, res) {
  const a = await ownAssignment(req, ['PENDING']);
  const { accept, reason } = req.valid.body;
  if (!accept && !reason) throw new ApiError(400, 'VALIDATION_ERROR', 'Give a reason for declining.');
  const claimed = await Assignment.findOneAndUpdate({ _id: a._id, status: 'PENDING' }, accept ? { status: 'ACCEPTED' } : { status: 'REJECTED', rejectionReason: reason });
  if (!claimed) throw new ApiError(409, 'STALE_STATUS', 'This assignment was just updated. Refresh and try again.');
  if (!accept) await life.transition(a.complaint, 'ASSIGNED', 'APPROVED', req.user._id, `Assignment declined: ${reason}`);
  ok(res);
}

export async function start(req, res) {
  const a = await ownAssignment(req, ['ACCEPTED']);
  await life.transition(a.complaint, 'ASSIGNED', 'IN_PROGRESS', req.user._id);
  ok(res);
}

export async function addNote(req, res) {
  const a = await ownAssignment(req, ['ACCEPTED']);
  await Assignment.updateOne({ _id: a._id }, { $push: { notes: { body: req.valid.body.body } } });
  const c = await Complaint.findById(a.complaint);
  if (c) await notifySafely({ recipients: [a.assignedBy], type: 'WORKER_UPDATE', pref: 'statusChanges', complaint: c, message: `The field worker added an update on “${c.title}”.` });
  ok(res);
}

export async function addBeforePhotos(req, res) {
  const a = await ownAssignment(req, ['ACCEPTED']);
  if (!req.files?.length) throw new ApiError(400, 'VALIDATION_ERROR', 'Choose at least one photo.');
  if (a.beforeImages.length + req.files.length > 10) throw new ApiError(400, 'VALIDATION_ERROR', 'An assignment can hold up to 10 before photos.');
  const images = await storeImages(req.files, 'Before work');
  await Assignment.updateOne({ _id: a._id }, { $push: { beforeImages: { $each: images } } });
  ok(res);
}

export async function complete(req, res) {
  const a = await ownAssignment(req, ['ACCEPTED']);
  const c = await Complaint.findById(a.complaint);
  if (c?.status !== 'IN_PROGRESS') throw new ApiError(409, 'INVALID_TRANSITION', 'Start the work before submitting a resolution.');
  const category = await Category.findById(c.category);
  if (category?.photoRequiredForResolution !== false && !req.files?.length) {
    throw new ApiError(400, 'EVIDENCE_REQUIRED', 'Attach at least one photo of the completed work.');
  }
  const images = await storeImages(req.files ?? [], 'After work');
  const done = await Assignment.findOneAndUpdate({ _id: a._id, status: 'ACCEPTED' }, {
    status: 'COMPLETED', completedAt: new Date(), resolutionDescription: req.valid.body.resolutionDescription, afterImages: images,
  });
  if (!done) {
    await removeImages(images);
    throw new ApiError(409, 'STALE_STATUS', 'This assignment was just updated. Refresh and try again.');
  }
  try {
    await life.transition(c._id, 'IN_PROGRESS', 'RESOLUTION_SUBMITTED', req.user._id);
  } catch (err) {
    await Assignment.updateOne({ _id: a._id }, { status: 'CANCELLED' });
    throw err;
  }
  ok(res);
}
