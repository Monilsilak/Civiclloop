import { User } from '../models/index.js';
import { hashPassword, verifyPassword } from '../services/auth.service.js';
import { audit } from '../services/audit.service.js';
import { clearRefreshCookie, revokeAllSessions } from '../services/token.service.js';
import { ROLES } from '../utils/constants.js';
import { ApiError } from '../utils/ApiError.js';
import { ok } from '../utils/response.js';
import mongoose from 'mongoose';

export function me(req, res) {
  ok(res, req.user.toPrivateProfile());
}

export async function updateMe(req, res) {
  req.user.set(req.valid.body);
  await req.user.save();
  ok(res, req.user.toPrivateProfile());
}

export async function changePassword(req, res) {
  const { currentPassword, newPassword } = req.valid.body;
  await verifyPassword(req.user._id, currentPassword);
  await User.updateOne({ _id: req.user._id }, { passwordHash: await hashPassword(newPassword) });
  await revokeAllSessions(req.user._id);
  await audit(req, 'auth.password_changed', 'User', req.user._id);
  clearRefreshCookie(res);
  ok(res);
}

export async function deactivateMe(req, res) {
  await verifyPassword(req.user._id, req.valid.body.password);
  if (req.user.role === ROLES.ADMIN) {
    const others = await User.countDocuments({ _id: mongoose.trusted({ $ne: req.user._id }), role: ROLES.ADMIN, isActive: true });
    if (!others) throw new ApiError(409, 'LAST_ADMIN', 'You are the only active administrator. Promote someone else first.');
  }
  await User.updateOne({ _id: req.user._id }, { isActive: false });
  await revokeAllSessions(req.user._id);
  await audit(req, 'user.self_deactivated', 'User', req.user._id);
  clearRefreshCookie(res);
  ok(res);
}
