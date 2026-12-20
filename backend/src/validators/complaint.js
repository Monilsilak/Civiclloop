import { z } from 'zod';
import { PRIORITIES, STATUSES } from '../utils/constants.js';

export const id = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const lng = z.coerce.number().min(-180).max(180);
const lat = z.coerce.number().min(-90).max(90);
const params = z.object({ id });
const fields = {
  title: z.string().trim().min(5, 'Title must be at least 5 characters').max(150),
  description: z.string().trim().min(10, 'Description must be at least 10 characters').max(5000),
  category: id,
  subcategory: z.string().trim().min(1, 'Choose a subcategory').max(100),
  address: z.string().trim().min(3, 'Enter the address').max(500),
  landmark: z.string().trim().min(1, 'Enter a nearby landmark').max(250),
  supportingInfo: z.string().trim().max(2000).default(''),
};

export const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  status: z.enum(STATUSES).optional(),
  category: id.optional(),
  area: id.optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  search: z.string().trim().max(100).optional(),
  mine: z.enum(['true', 'false']).optional(),
});

export const complaintSchemas = {
  list: { query: listQuery },
  get: { params },
  create: {
    body: z.object({
      ...fields,
      lng, lat,
      area: id.optional(),
      occurredAt: z.coerce.date().refine((d) => d.getTime() < Date.now() + 5 * 60000, 'Date cannot be in the future'),
      reportedPriority: z.enum(PRIORITIES).default('MEDIUM'),
      idempotencyKey: z.string().uuid(),
    }).strict(),
  },
  update: {
    params,
    body: z.object({
      title: fields.title, description: fields.description, address: fields.address,
      landmark: z.string().trim().max(250), supportingInfo: z.string().trim().max(2000),
    }).partial().strict(),
  },
  duplicates: {
    body: z.object({ category: id, lng, lat, title: z.string().max(150).default(''), description: z.string().max(5000).default('') }).strict(),
  },
};
