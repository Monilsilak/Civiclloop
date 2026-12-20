import mongoose from 'mongoose';
import { logger } from '../config/logger.js';
import { Complaint, getSettings } from '../models/index.js';
import { transition } from '../services/lifecycle.service.js';
import { recomputePriority } from '../services/priority.service.js';

const t = mongoose.trusted;
const ESCALATABLE = ['APPROVED', 'ASSIGNED', 'IN_PROGRESS', 'REOPENED'];
const OPEN = [...ESCALATABLE, 'REPORTED', 'UNDER_REVIEW', 'RESOLUTION_SUBMITTED', 'COMMUNITY_VERIFICATION', 'ESCALATED'];

/** Escalates complaints past their due date plus the configured grace period. Safe to run repeatedly. */
export async function runEscalation(now = new Date()) {
  const settings = await getSettings();
  if (!settings.escalationEnabled) return 0;
  const cutoff = new Date(now.getTime() - settings.escalationGraceHours * 36e5);
  const due = await Complaint.find({ status: t({ $in: ESCALATABLE }), dueAt: t({ $lt: cutoff }) }).limit(500);
  let count = 0;
  for (const c of due) {
    try {
      await transition(c._id, c.status, 'ESCALATED', null, `Automatically escalated: more than ${settings.escalationGraceHours} hours past the target resolution time`);
      count++;
    } catch (err) {
      // Someone moved the complaint between the query and the update. That is fine.
      if (err.code !== 'STALE_STATUS') logger.error({ err: err.message, id: String(c._id) }, 'Escalation failed');
    }
  }
  return count;
}

export function startJobs() {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const escalated = await runEscalation();
      // Age is a priority factor, so open complaints are rescored too.
      const open = await Complaint.find({ status: t({ $in: OPEN }) }).sort({ updatedAt: 1 }).limit(300).distinct('_id');
      for (const id of open) await recomputePriority(id);
      if (escalated) logger.info({ escalated }, 'Escalation job finished');
    } catch (err) {
      logger.error({ err: err.message }, 'Scheduled job failed');
    } finally {
      running = false;
    }
  };
  tick();
  const timer = setInterval(tick, 60 * 60 * 1000);
  timer.unref();
  return () => clearInterval(timer);
}
