import { AuditLog, User } from '../models/index.js';
import { audit } from '../services/audit.service.js';
import { revokeAllSessions } from '../services/token.service.js';
import { ApiError } from '../utils/ApiError.js';
import { ok, pageMeta } from '../utils/response.js';

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function listUsers(req, res) {
  const { page, limit, search, role } = req.valid.query;
  const filter = {};
  if (role) filter.role = role;
  if (search) {
    const rx = new RegExp(escapeRegex(search), 'i');
    filter.$or = [{ name: rx }, { email: rx }];
  }
  const [users, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter),
  ]);
  ok(res, users.map((u) => u.toPrivateProfile()), { meta: pageMeta(page, limit, total) });
}

async function findOtherUser(req) {
  // Blocking self-modification also guarantees at least one admin (the caller) always remains.
  if (req.valid.params.id === String(req.user._id)) {
    throw new ApiError(409, 'SELF_MODIFICATION', 'You cannot change your own role or status here.');
  }
  const user = await User.findById(req.valid.params.id);
  if (!user) throw new ApiError(404, 'NOT_FOUND', 'User not found.');
  return user;
}

export async function changeRole(req, res) {
  const user = await findOtherUser(req);
  const from = user.role;
  const to = req.valid.body.role;
  if (from !== to) {
    user.role = to;
    await user.save();
    await revokeAllSessions(user._id);
    await audit(req, 'user.role_changed', 'User', user._id, { from, to });
  }
  ok(res, user.toPrivateProfile());
}

export async function changeStatus(req, res) {
  const user = await findOtherUser(req);
  const { isActive } = req.valid.body;
  if (user.isActive !== isActive) {
    user.isActive = isActive;
    await user.save();
    if (!isActive) await revokeAllSessions(user._id);
    await audit(req, isActive ? 'user.reactivated' : 'user.deactivated', 'User', user._id);
  }
  ok(res, user.toPrivateProfile());
}

export async function listAuditLogs(req, res) {
  const { page, limit } = req.valid.query;
  const [logs, total] = await Promise.all([
    AuditLog.find().sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).populate('actor', 'name email'),
    AuditLog.countDocuments(),
  ]);
  const data = logs.map((l) => ({
    id: String(l._id),
    action: l.action,
    targetType: l.targetType,
    targetId: l.targetId ? String(l.targetId) : null,
    changes: l.changes ?? null,
    actor: l.actor ? { name: l.actor.name, email: l.actor.email } : null,
    createdAt: l.createdAt,
  }));
  ok(res, data, { meta: pageMeta(page, limit, total) });
}
