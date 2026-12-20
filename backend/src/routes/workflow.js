import { Router } from 'express';
import { z } from 'zod';
import * as w from '../controllers/workflow.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { images } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';
import { ROLES, STATUSES } from '../utils/constants.js';
import { id, listQuery } from '../validators/complaint.js';

const params = z.object({ id });
const text = z.string().trim().max(2000);
const staff = requireRole(ROLES.COMMUNITY_MANAGER, ROLES.ADMIN);
const worker = requireRole(ROLES.FIELD_WORKER);
const flag = z.enum(['true', 'false']).optional();

export const workflowRoutes = Router();
const r = workflowRoutes;
const auth = requireAuth;

r.get('/manage/queue', auth, staff, validate({ query: listQuery.extend({ overdue: flag }) }), w.queue);
r.get('/manage/assignment-options', auth, staff, w.assignmentOptions);
r.post('/complaints/:id/status', auth, staff, validate({ params, body: z.object({ to: z.enum(STATUSES), explanation: text.default(''), duplicateOf: id.optional() }).strict() }), w.changeStatus);
r.post('/complaints/:id/assign', auth, staff, validate({ params, body: z.object({ workerId: id, departmentId: id.optional() }).strict() }), w.assign);
r.get('/complaints/:id/timeline', auth, validate({ params }), w.timeline);
r.post('/complaints/:id/verify', auth, validate({ params, body: z.object({ decision: z.enum(['CONFIRM', 'DISPUTE']), comment: text.default('') }).strict() }), w.verify);
r.post('/complaints/:id/reopen', auth, validate({ params, body: z.object({ reason: text.min(5, 'Tell us why this should be reopened') }).strict() }), w.requestReopen);

r.get('/assignments', auth, worker, validate({ query: z.object({ page: z.coerce.number().int().min(1).default(1), limit: z.coerce.number().int().min(1).max(100).default(20), history: flag }) }), w.myAssignments);
r.post('/assignments/:id/respond', auth, worker, validate({ params, body: z.object({ accept: z.boolean(), reason: text.default('') }).strict() }), w.respond);
r.post('/assignments/:id/start', auth, worker, validate({ params }), w.start);
r.post('/assignments/:id/notes', auth, worker, validate({ params, body: z.object({ body: text.min(1, 'Write a note first') }).strict() }), w.addNote);
r.post('/assignments/:id/before-photos', auth, worker, validate({ params }), images, w.addBeforePhotos);
r.post('/assignments/:id/complete', auth, worker, images, validate({ params, body: z.object({ resolutionDescription: z.string().trim().min(10, 'Describe the work that was done').max(5000) }).strict() }), w.complete);
