import { Router } from 'express';
import { complaintRoutes } from './complaints.js';
import { workflowRoutes } from './workflow.js';
import { communityRoutes } from './community.js';
import { insightRoutes } from './insights.js';
import * as admin from '../controllers/admin.controller.js';
import * as auth from '../controllers/auth.controller.js';
import * as user from '../controllers/user.controller.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { credentialLimiter, csrfGuard, emailLimiter } from '../middleware/security.js';
import { validate } from '../middleware/validate.js';
import { ROLES } from '../utils/constants.js';
import { schemas as s } from '../validators/schemas.js';

export const v1 = Router();

const authRoutes = Router();
authRoutes.post('/register', csrfGuard, credentialLimiter, validate(s.register), auth.register);
authRoutes.post('/login', csrfGuard, credentialLimiter, validate(s.login), auth.login);
authRoutes.post('/refresh', csrfGuard, auth.refresh);
authRoutes.post('/logout', csrfGuard, auth.logout);
authRoutes.post('/verify-email', credentialLimiter, validate(s.verifyEmail), auth.verifyEmail);
authRoutes.post('/resend-verification', requireAuth, emailLimiter, auth.resendVerification);
authRoutes.post('/forgot-password', emailLimiter, validate(s.forgotPassword), auth.forgotPassword);
authRoutes.post('/reset-password', credentialLimiter, validate(s.resetPassword), auth.resetPassword);

const userRoutes = Router();
userRoutes.use(requireAuth);
userRoutes.get('/me', user.me);
userRoutes.patch('/me', validate(s.updateProfile), user.updateMe);
userRoutes.post('/me/password', credentialLimiter, validate(s.changePassword), user.changePassword);
userRoutes.post('/me/deactivate', credentialLimiter, validate(s.deactivate), user.deactivateMe);

const adminRoutes = Router();
adminRoutes.use(requireAuth, requireRole(ROLES.ADMIN));
adminRoutes.get('/users', validate(s.listUsers), admin.listUsers);
adminRoutes.patch('/users/:id/role', validate(s.changeRole), admin.changeRole);
adminRoutes.patch('/users/:id/status', validate(s.changeStatus), admin.changeStatus);
adminRoutes.get('/audit-logs', validate(s.listAuditLogs), admin.listAuditLogs);

v1.use('/auth', authRoutes);
v1.use('/users', userRoutes);
v1.use('/complaints', complaintRoutes);
v1.use(insightRoutes);
v1.use('/admin', adminRoutes);
v1.use(workflowRoutes);
v1.use(communityRoutes);
