import { AuditLog } from '../models/index.js';
import { logger } from '../config/logger.js';

export async function audit(req, action, targetType, targetId, changes) {
  try {
    await AuditLog.create({ actor: req.user?._id ?? null, action, targetType, targetId, changes, ip: req.ip });
  } catch (err) {
    logger.error({ err: err.message, action }, 'Failed to write audit log');
  }
}
