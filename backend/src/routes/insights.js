import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { buildFilter } from '../controllers/complaint.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { Area, Category, Complaint, Department, User, getSettings } from '../models/index.js';
import { audit } from '../services/audit.service.js';
import { buildReport, csvCell, workerStats } from '../services/analytics.service.js';
import { ROLES } from '../utils/constants.js';
import { ApiError } from '../utils/ApiError.js';
import { ok } from '../utils/response.js';
import { id, listQuery } from '../validators/complaint.js';

const t = mongoose.trusted;
const staff = [requireAuth, requireRole(ROLES.COMMUNITY_MANAGER, ROLES.ADMIN)];
const admin = [requireAuth, requireRole(ROLES.ADMIN)];
const range = z.object({
  from: z.coerce.date().optional(), to: z.coerce.date().optional(),
  includeDemo: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
});
const scopeFor = async (user) => (user.role === ROLES.ADMIN ? null : Area.find({ managers: user._id }).distinct('_id'));

export const insightRoutes = Router();
const r = insightRoutes;

// Public: aggregate numbers only. No titles, addresses, photos or people.
let publicCache = { at: 0, data: null };
r.get('/public/stats', async (_req, res) => {
  if (Date.now() - publicCache.at > 60_000) {
    const x = await buildReport({});
    publicCache = {
      at: Date.now(),
      data: {
        total: x.total, unresolved: x.unresolved, overdue: x.overdue, resolved: x.resolved,
        avgResolutionDays: x.avgResolutionDays, byCategory: x.byCategory,
        byArea: x.byArea.map(({ label, count, health }) => ({ label, count, health })),
        hotspots: x.hotspots.map(({ category, count }) => ({ category, count })),
      },
    };
  }
  ok(res, publicCache.data);
});

r.get('/analytics', staff, validate({ query: range }), async (req, res) => {
  const [report, workers] = await Promise.all([
    buildReport({ ...req.valid.query, areaScope: await scopeFor(req.user) }),
    req.user.role === ROLES.ADMIN ? workerStats() : [],
  ]);
  ok(res, { ...report, workers });
});

r.get('/analytics/export', staff, validate({ query: listQuery.pick({ from: true, to: true }).extend({ includeDemo: range.shape.includeDemo }) }), async (req, res) => {
  const { includeDemo, ...q } = req.valid.query;
  const filter = { ...buildFilter(q, req.user), isHidden: false };
  if (!includeDemo) filter.isDemo = t({ $ne: true });
  const areas = await scopeFor(req.user);
  if (areas) filter.$and = [{ $or: [{ area: null }, { area: t({ $in: areas }) }] }];
  const items = await Complaint.find(filter).sort({ createdAt: -1 }).limit(20000).populate('category', 'name').populate('area', 'name');
  const rows = [
    ['ID', 'Title', 'Category', 'Area', 'Status', 'Priority', 'Address', 'Supporters', 'Created', 'Due', 'Resolved', 'Sample data'],
    ...items.map((c) => [c._id, c.title, c.category?.name, c.area?.name, c.status, c.priority.level, c.address, c.supporters.length, c.createdAt, c.dueAt, c.resolvedAt, c.isDemo ? 'yes' : 'no']),
  ];
  res.type('text/csv').attachment('civicloop-complaints.csv').send('﻿' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n'));
});

// ----- Admin configuration -----
const name = z.string().trim().min(2).max(100);
const category = z.object({
  name, slug: z.string().trim().toLowerCase().regex(/^[a-z0-9-]+$/, 'Slug: lowercase letters, numbers and dashes'),
  subcategories: z.array(z.string().trim().min(1).max(100)).min(1, 'Add at least one subcategory'),
  safetyWeight: z.number().min(0).max(10), slaHours: z.number().min(1),
  photoRequiredForResolution: z.boolean(), isActive: z.boolean(),
}).partial().strict();
const area = z.object({ name, city: name, managers: z.array(id), isActive: z.boolean() }).partial().strict();
const department = z.object({
  name, description: z.string().max(500), isActive: z.boolean(),
  teams: z.array(z.object({ name, members: z.array(id).default([]) }).strict()),
}).partial().strict();

async function assertRole(ids, role) {
  const unique = [...new Set(ids)];
  if (unique.length && (await User.countDocuments({ _id: t({ $in: unique }), role, isActive: true })) !== unique.length) {
    throw new ApiError(400, 'VALIDATION_ERROR', `Every selected person must be an active ${role.replace('_', ' ')}.`);
  }
}
const resources = {
  categories: { Model: Category, schema: category, required: ['name', 'slug', 'subcategories'] },
  areas: { Model: Area, schema: area, required: ['name', 'city'], check: (b) => assertRole(b.managers ?? [], ROLES.COMMUNITY_MANAGER) },
  departments: { Model: Department, schema: department, required: ['name'], check: (b) => assertRole((b.teams ?? []).flatMap((x) => x.members), ROLES.FIELD_WORKER) },
};

for (const [path, { Model, schema, required, check }] of Object.entries(resources)) {
  r.get(`/admin/${path}`, admin, async (_req, res) => ok(res, await Model.find().sort('name').lean()));
  r.post(`/admin/${path}`, admin, validate({ body: schema }), async (req, res) => {
    const missing = required.find((k) => req.valid.body[k] === undefined);
    if (missing) throw new ApiError(400, 'VALIDATION_ERROR', `${missing} is required`);
    await check?.(req.valid.body);
    const doc = await Model.create(req.valid.body);
    await audit(req, `${path}.created`, Model.modelName, doc._id);
    ok(res, doc, { status: 201 });
  });
  r.patch(`/admin/${path}/:id`, admin, validate({ params: z.object({ id }), body: schema }), async (req, res) => {
    await check?.(req.valid.body);
    const doc = await Model.findByIdAndUpdate(req.valid.params.id, { $set: req.valid.body }, { new: true, runValidators: true });
    if (!doc) throw new ApiError(404, 'NOT_FOUND', 'Record not found.');
    await audit(req, `${path}.updated`, Model.modelName, doc._id, req.valid.body);
    ok(res, doc);
  });
}

const settings = z.object({
  confirmationsToResolve: z.number().int().min(1), disputesToReopen: z.number().int().min(1),
  escalationEnabled: z.boolean(), escalationGraceHours: z.number().min(0),
  priorityHighScore: z.number().min(1).max(100), priorityCriticalScore: z.number().min(1).max(100),
}).partial().strict();

r.get('/admin/settings', admin, async (_req, res) => ok(res, await getSettings()));
r.patch('/admin/settings', admin, validate({ body: settings }), async (req, res) => {
  const doc = await getSettings();
  doc.set(req.valid.body);
  if (doc.priorityHighScore >= doc.priorityCriticalScore) throw new ApiError(400, 'VALIDATION_ERROR', 'The critical threshold must be higher than the high threshold.');
  await doc.save();
  await audit(req, 'settings.updated', 'Setting', doc._id, req.valid.body);
  ok(res, doc);
});
