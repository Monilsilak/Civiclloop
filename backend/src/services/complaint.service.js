import { Complaint } from '../models/index.js';
import { ROLES } from '../utils/constants.js';
import { ApiError } from '../utils/ApiError.js';

export const isStaff = (user) => [ROLES.COMMUNITY_MANAGER, ROLES.ADMIN].includes(user.role);

export async function loadVisible(id, user) {
  const c = await Complaint.findById(id);
  if (!c || (c.isHidden && !isStaff(user))) throw new ApiError(404, 'NOT_FOUND', 'Complaint not found.');
  return c;
}

/** The only shape in which a complaint leaves the API. Never includes reporter contact details. */
export function serialize(c, user) {
  const uid = String(user._id);
  const mine = String(c.reporter) === uid;
  const has = (list) => list.some((x) => String(x) === uid);
  return {
    id: String(c._id),
    title: c.title,
    description: c.description,
    category: String(c.category),
    subcategory: c.subcategory,
    images: c.images.map(({ url, alt }) => ({ url, alt })),
    lng: c.location.coordinates[0],
    lat: c.location.coordinates[1],
    address: c.address,
    landmark: c.landmark,
    area: c.area ? String(c.area) : null,
    occurredAt: c.occurredAt,
    supportingInfo: mine || isStaff(user) ? c.supportingInfo : undefined,
    status: c.status,
    priority: c.priority,
    supporterCount: c.supporters.length,
    supported: has(c.supporters),
    following: has(c.followers),
    mine,
    duplicateOf: c.duplicateOf ? String(c.duplicateOf) : null,
    dueAt: c.dueAt,
    resolvedAt: c.resolvedAt,
    isHidden: c.isHidden,
    isDemo: c.isDemo,
    createdAt: c.createdAt,
  };
}
