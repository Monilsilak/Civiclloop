import mongoose from 'mongoose';
import { Area, Assignment, Complaint, ComplaintHistory, User, Verification, getSettings } from '../models/index.js';
import { ROLES } from '../utils/constants.js';
import { ApiError } from '../utils/ApiError.js';
import { notifyStatusChange } from './notification.service.js';

const t = mongoose.trusted;

/** Every legal edge of the lifecycle. Anything not listed here is impossible. */
export const TRANSITIONS = {
  REPORTED: ['UNDER_REVIEW', 'REJECTED', 'DUPLICATE'],
  UNDER_REVIEW: ['APPROVED', 'REJECTED', 'DUPLICATE'],
  APPROVED: ['ASSIGNED', 'REJECTED', 'ESCALATED'],
  ASSIGNED: ['IN_PROGRESS', 'APPROVED', 'ESCALATED'],
  IN_PROGRESS: ['RESOLUTION_SUBMITTED', 'ESCALATED'],
  RESOLUTION_SUBMITTED: ['COMMUNITY_VERIFICATION', 'REOPENED'],
  COMMUNITY_VERIFICATION: ['RESOLVED', 'REOPENED'],
  RESOLVED: ['REOPENED', 'CLOSED'],
  REOPENED: ['ASSIGNED', 'ESCALATED'],
  ESCALATED: ['ASSIGNED', 'CLOSED'],
  REJECTED: ['CLOSED'],
  DUPLICATE: ['CLOSED'],
  CLOSED: [],
};

// Targets staff may select directly. The others only happen through a specific
// action (assigning, starting work, submitting evidence).
const STAFF_TARGETS = ['UNDER_REVIEW', 'APPROVED', 'REJECTED', 'DUPLICATE', 'COMMUNITY_VERIFICATION', 'RESOLVED', 'REOPENED', 'ESCALATED', 'CLOSED'];
const NEEDS_EXPLANATION = ['REJECTED', 'DUPLICATE', 'RESOLVED', 'REOPENED', 'ESCALATED', 'CLOSED'];
const ACTIVE_ASSIGNMENT = ['PENDING', 'ACCEPTED'];

/**
 * The single place where a complaint's status changes. The update is conditional on
 * the old status, so of two concurrent transitions only one can succeed.
 */
export async function transition(id, from, to, actorId, explanation = '', extra = {}) {
  if (!TRANSITIONS[from]?.includes(to)) throw new ApiError(409, 'INVALID_TRANSITION', `A complaint cannot move from ${from} to ${to}.`);
  const set = { status: to, ...extra };
  if (to === 'RESOLVED') set.resolvedAt = new Date();
  if (to === 'REOPENED') set.resolvedAt = null;
  const c = await Complaint.findOneAndUpdate({ _id: id, status: from }, { $set: set }, { new: true });
  if (!c) throw new ApiError(409, 'STALE_STATUS', 'This complaint was just updated by someone else. Refresh and try again.');
  await ComplaintHistory.create({ complaint: id, fromStatus: from, toStatus: to, actor: actorId, explanation });
  if (['ESCALATED', 'REOPENED', 'CLOSED'].includes(to)) {
    await Assignment.updateMany({ complaint: id, status: t({ $in: ACTIVE_ASSIGNMENT }) }, { status: 'CANCELLED' });
  }
  await notifyStatusChange(c, actorId);
  return c;
}

/** Admins manage everything; managers manage their areas plus complaints with no area. */
export async function canManage(user, complaint) {
  if (user.role === ROLES.ADMIN) return true;
  if (user.role !== ROLES.COMMUNITY_MANAGER) return false;
  if (!complaint.area) return true;
  return Boolean(await Area.exists({ _id: complaint.area, managers: user._id }));
}

async function assertManages(user, complaint) {
  if (!(await canManage(user, complaint))) throw new ApiError(403, 'FORBIDDEN', 'This complaint is outside the areas you manage.');
}

export async function staffTransition(user, complaint, { to, explanation, duplicateOf }) {
  await assertManages(user, complaint);
  if (!STAFF_TARGETS.includes(to)) throw new ApiError(403, 'FORBIDDEN', 'That status is set by a specific workflow step.');
  if (NEEDS_EXPLANATION.includes(to) && !explanation) throw new ApiError(400, 'VALIDATION_ERROR', 'Please give an explanation for this change.');
  // ASSIGNED -> APPROVED exists only for a worker declining the job.
  if (complaint.status === 'ASSIGNED' && to === 'APPROVED') throw new ApiError(409, 'INVALID_TRANSITION', 'Only the assigned worker can decline an assignment.');
  const extra = {};
  if (to === 'DUPLICATE') {
    if (!duplicateOf || duplicateOf === String(complaint._id) || !(await Complaint.exists({ _id: duplicateOf }))) {
      throw new ApiError(400, 'VALIDATION_ERROR', 'Choose the original complaint this duplicates.');
    }
    extra.duplicateOf = duplicateOf;
  }
  return transition(complaint._id, complaint.status, to, user._id, explanation, extra);
}

export async function assign(user, complaint, { workerId, departmentId }) {
  await assertManages(user, complaint);
  const worker = await User.exists({ _id: workerId, role: ROLES.FIELD_WORKER, isActive: true });
  if (!worker) throw new ApiError(400, 'VALIDATION_ERROR', 'Choose an active field worker.');
  const assignment = await Assignment.create({ complaint: complaint._id, worker: workerId, assignedBy: user._id, department: departmentId });
  try {
    await transition(complaint._id, complaint.status, 'ASSIGNED', user._id);
  } catch (err) {
    await Assignment.deleteOne({ _id: assignment._id });
    throw err;
  }
  return assignment;
}

export async function verify(user, complaint, { decision, comment }) {
  if (complaint.status !== 'COMMUNITY_VERIFICATION') throw new ApiError(409, 'INVALID_TRANSITION', 'This complaint is not awaiting verification.');
  const isReporter = String(complaint.reporter) === String(user._id);
  if (!isReporter && !complaint.supporters.some((s) => String(s) === String(user._id))) {
    throw new ApiError(403, 'FORBIDDEN', 'Only the reporter and residents supporting this complaint can verify it.');
  }
  if (decision === 'DISPUTE' && !comment) throw new ApiError(400, 'VALIDATION_ERROR', 'Tell us what is still wrong.');
  const assignment = await Assignment.findOne({ complaint: complaint._id, status: 'COMPLETED' }).sort({ completedAt: -1 });
  if (!assignment) throw new ApiError(409, 'NO_EVIDENCE', 'There is no completed work to verify.');
  if (String(assignment.worker) === String(user._id)) throw new ApiError(403, 'FORBIDDEN', 'You cannot verify your own work.');
  try {
    await Verification.create({ complaint: complaint._id, assignment: assignment._id, user: user._id, decision, comment });
  } catch (err) {
    if (err.code === 11000) throw new ApiError(409, 'ALREADY_VOTED', 'You have already responded to this resolution.');
    throw err;
  }
  // The reporter decides alone; otherwise the configurable thresholds apply.
  const [settings, count] = await Promise.all([getSettings(), Verification.countDocuments({ assignment: assignment._id, decision })]);
  if (decision === 'CONFIRM' && (isReporter || count >= settings.confirmationsToResolve)) {
    return transition(complaint._id, 'COMMUNITY_VERIFICATION', 'RESOLVED', user._id, isReporter ? 'Confirmed by the reporter' : `Confirmed by ${count} residents`);
  }
  if (decision === 'DISPUTE' && (isReporter || count >= settings.disputesToReopen)) {
    return transition(complaint._id, 'COMMUNITY_VERIFICATION', 'REOPENED', user._id, comment);
  }
  return complaint;
}
