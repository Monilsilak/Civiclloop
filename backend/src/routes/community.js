import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import { z } from 'zod';
import { env } from '../config/env.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { Comment, Complaint, Notification, Report } from '../models/index.js';
import { buildFilter } from '../controllers/complaint.controller.js';
import { audit } from '../services/audit.service.js';
import { loadVisible, serialize, isStaff } from '../services/complaint.service.js';
import { notifySafely } from '../services/notification.service.js';
import { ROLES } from '../utils/constants.js';
import { ApiError } from '../utils/ApiError.js';
import { ok, pageMeta } from '../utils/response.js';
import { id, listQuery } from '../validators/complaint.js';

const t = mongoose.trusted;
const params = z.object({ id });
const staff = requireRole(ROLES.COMMUNITY_MANAGER, ROLES.ADMIN);
const paging = z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20) });
const writeLimit = rateLimit({
  windowMs: 10 * 60 * 1000, limit: 20, skip: () => env.isTest,
  handler: (_req, _res, next) => next(new ApiError(429, 'RATE_LIMITED', 'You are posting too quickly. Try again in a few minutes.')),
});

export const communityRoutes = Router();
const r = communityRoutes;
const auth = requireAuth;

// ----- Comments -----
r.get('/complaints/:id/comments', auth, validate({ params, query: paging }), async (req, res) => {
  const c = await loadVisible(req.valid.params.id, req.user);
  const { page, limit } = req.valid.query;
  const filter = { complaint: c._id, ...(!isStaff(req.user) && { isHidden: false }) };
  const [items, total] = await Promise.all([
    Comment.find(filter).sort({ createdAt: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).populate('author', 'name role'),
    Comment.countDocuments(filter),
  ]);
  ok(res, items.map((m) => ({
    id: String(m._id), body: m.body, parent: m.parent ? String(m.parent) : null, createdAt: m.createdAt,
    // Only a first name and role are public. No email or phone.
    author: m.author ? { name: m.author.name.split(' ')[0], role: m.author.role } : { name: 'Former user', role: null },
  })), { meta: pageMeta(page, limit, total) });
});

r.post('/complaints/:id/comments', auth, writeLimit, validate({ params, body: z.object({ body: z.string().trim().min(1, 'Write a comment first').max(2000), parent: id.optional() }).strict() }), async (req, res) => {
  const c = await loadVisible(req.valid.params.id, req.user);
  const { body, parent } = req.valid.body;
  if (parent && !(await Comment.exists({ _id: parent, complaint: c._id }))) throw new ApiError(400, 'VALIDATION_ERROR', 'The comment you are replying to no longer exists.');
  const comment = await Comment.create({ complaint: c._id, author: req.user._id, body, parent: parent ?? null });
  await notifySafely({ recipients: c.followers, exclude: req.user._id, type: 'COMMENT', pref: 'comments', complaint: c, message: `New comment on “${c.title}”.` });
  ok(res, { id: String(comment._id) }, { status: 201 });
});

// ----- Flags and moderation -----
r.post('/reports', auth, writeLimit, validate({ body: z.object({ targetType: z.enum(['Complaint', 'Comment']), target: id, reason: z.string().trim().min(5, 'Tell us what is wrong').max(1000) }).strict() }), async (req, res) => {
  const { targetType, target } = req.valid.body;
  if (targetType === 'Complaint') await loadVisible(target, req.user);
  else {
    const comment = await Comment.findById(target);
    if (!comment) throw new ApiError(404, 'NOT_FOUND', 'Comment not found.');
    await loadVisible(comment.complaint, req.user);
  }
  try {
    await Report.create({ ...req.valid.body, reporter: req.user._id });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'ALREADY_REPORTED', 'You have already reported this.');
    throw err;
  }
  ok(res, null, { status: 201 });
});

r.get('/moderation/reports', auth, staff, validate({ query: paging }), async (req, res) => {
  const { page, limit } = req.valid.query;
  const [items, total] = await Promise.all([
    Report.find({ status: 'OPEN' }).sort({ createdAt: 1, _id: 1 }).skip((page - 1) * limit).limit(limit).populate('target'),
    Report.countDocuments({ status: 'OPEN' }),
  ]);
  ok(res, items.map((x) => ({
    id: String(x._id), targetType: x.targetType, reason: x.reason, createdAt: x.createdAt,
    preview: x.target ? (x.target.title ?? x.target.body) : 'Content no longer exists',
    complaintId: x.target ? String(x.targetType === 'Comment' ? x.target.complaint : x.target._id) : null,
  })), { meta: pageMeta(page, limit, total) });
});

r.post('/moderation/reports/:id', auth, staff, validate({ params, body: z.object({ action: z.enum(['hide', 'dismiss']) }).strict() }), async (req, res) => {
  const report = await Report.findOne({ _id: req.valid.params.id, status: 'OPEN' });
  if (!report) throw new ApiError(404, 'NOT_FOUND', 'This report has already been handled.');
  const hide = req.valid.body.action === 'hide';
  if (hide) {
    await (report.targetType === 'Comment' ? Comment : Complaint).updateOne({ _id: report.target }, { isHidden: true });
    await Report.updateMany({ targetType: report.targetType, target: report.target, status: 'OPEN' }, { status: 'ACTIONED', reviewedBy: req.user._id });
  } else {
    await Report.updateOne({ _id: report._id }, { status: 'DISMISSED', reviewedBy: req.user._id });
  }
  await audit(req, `moderation.${req.valid.body.action}`, report.targetType, report.target);
  ok(res);
});

// ----- Notifications -----
r.get('/notifications', auth, validate({ query: paging }), async (req, res) => {
  const { page, limit } = req.valid.query;
  const filter = { recipient: req.user._id };
  const [items, total, unread] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    Notification.countDocuments(filter),
    Notification.countDocuments({ ...filter, readAt: null }),
  ]);
  ok(res, items.map((n) => ({ id: String(n._id), message: n.message, complaint: n.complaint ? String(n.complaint) : null, read: Boolean(n.readAt), createdAt: n.createdAt, isDemo: n.isDemo })), { meta: { ...pageMeta(page, limit, total), unread } });
});

r.post('/notifications/read', auth, async (req, res) => {
  await Notification.updateMany({ recipient: req.user._id, readAt: null }, { readAt: new Date() });
  ok(res);
});

// ----- Map discovery -----
r.get('/map/complaints', auth, validate({ query: listQuery }), async (req, res) => {
  const items = await Complaint.find(buildFilter(req.valid.query, req.user)).sort({ createdAt: -1 }).limit(1000);
  ok(res, items.map((c) => serialize(c, req.user)));
});
