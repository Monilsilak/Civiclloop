import mongoose from 'mongoose';
import { logger } from '../config/logger.js';
import { Assignment, Notification, User } from '../models/index.js';
import { sendNotificationEmail } from './email.service.js';

const t = mongoose.trusted;
const readable = (s) => s.toLowerCase().replaceAll('_', ' ');

const STATUS_MESSAGES = {
  APPROVED: 'was approved',
  REJECTED: 'was rejected',
  ASSIGNED: 'was assigned to a field worker',
  IN_PROGRESS: 'is being worked on',
  RESOLUTION_SUBMITTED: 'has resolution evidence awaiting review',
  COMMUNITY_VERIFICATION: 'needs your verification',
  REOPENED: 'was reopened',
  ESCALATED: 'was escalated',
};

/**
 * Creates one notification per recipient, skipping the person who caused the event
 * and anyone who switched this kind of notification off.
 */
export async function notify({ recipients, exclude, type, pref, complaint, message }) {
  const ids = [...new Set(recipients.filter(Boolean).map(String))].filter((id) => id !== String(exclude));
  if (!ids.length) return;
  const users = await User.find({ _id: t({ $in: ids }), isActive: true, [`notificationPrefs.${pref}`]: t({ $ne: false }) });
  if (!users.length) return;
  await Notification.insertMany(users.map((u) => ({ recipient: u._id, type, complaint: complaint._id, message })));
  for (const u of users) if (u.notificationPrefs.email && u.emailVerifiedAt) sendNotificationEmail(u.email, message, complaint._id);
}

// Notifications are best-effort: a failure here must never undo the action that triggered it.
export async function notifyStatusChange(c, actorId) {
  try {
    const recipients = [c.reporter, ...c.followers];
    if (c.status === 'COMMUNITY_VERIFICATION') recipients.push(...c.supporters);
    if (c.status === 'ASSIGNED') {
      recipients.push(...(await Assignment.find({ complaint: c._id, status: 'PENDING' }).distinct('worker')));
    }
    await notify({
      recipients, exclude: actorId, type: c.status, pref: 'statusChanges', complaint: c,
      message: `“${c.title}” ${STATUS_MESSAGES[c.status] ?? `is now ${readable(c.status)}`}.`,
    });
  } catch (err) {
    logger.error({ err: err.message }, 'Failed to create notifications');
  }
}

export async function notifySafely(args) {
  try { await notify(args); } catch (err) { logger.error({ err: err.message }, 'Failed to create notifications'); }
}
