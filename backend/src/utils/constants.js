export const ROLES = Object.freeze({
  RESIDENT: 'resident',
  FIELD_WORKER: 'field_worker',
  COMMUNITY_MANAGER: 'community_manager',
  ADMIN: 'admin',
});

export const STATUSES = Object.freeze([
  'REPORTED', 'UNDER_REVIEW', 'APPROVED', 'ASSIGNED', 'IN_PROGRESS',
  'RESOLUTION_SUBMITTED', 'COMMUNITY_VERIFICATION', 'RESOLVED',
  'REJECTED', 'DUPLICATE', 'ESCALATED', 'REOPENED', 'CLOSED',
]);

export const PRIORITIES = Object.freeze(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']);
