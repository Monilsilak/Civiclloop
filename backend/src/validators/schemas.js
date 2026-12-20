import { z } from 'zod';
import { ROLES } from '../utils/constants.js';

const email = z.string().trim().toLowerCase().email('Enter a valid email address').max(254);
const password = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  // bcrypt silently ignores everything after 72 bytes.
  .refine((v) => Buffer.byteLength(v, 'utf8') <= 72, 'Password must be at most 72 bytes')
  .refine((v) => /[a-zA-Z]/.test(v) && /\d/.test(v), 'Password needs at least one letter and one number');
const name = z.string().trim().min(2, 'Name must be at least 2 characters').max(100);
const token = z.string().min(20).max(200);
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

const pagination = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
};

// `.strict()` rejects unknown keys, e.g. a client trying to send { role: 'admin' }.
export const schemas = {
  register: { body: z.object({ name, email, password }).strict() },
  login: { body: z.object({ email, password: z.string().min(1).max(200) }).strict() },
  verifyEmail: { body: z.object({ token }).strict() },
  forgotPassword: { body: z.object({ email }).strict() },
  resetPassword: { body: z.object({ token, password }).strict() },
  updateProfile: {
    body: z
      .object({
        name: name.optional(),
        phone: z.string().trim().max(20).regex(/^[+\d\s()-]*$/, 'Enter a valid phone number').optional(),
        notificationPrefs: z
          .object({ email: z.boolean(), statusChanges: z.boolean(), comments: z.boolean() })
          .strict()
          .optional(),
      })
      .strict(),
  },
  changePassword: { body: z.object({ currentPassword: z.string().min(1).max(200), newPassword: password }).strict() },
  deactivate: { body: z.object({ password: z.string().min(1).max(200) }).strict() },
  listUsers: {
    query: z.object({
      ...pagination,
      search: z.string().trim().max(100).optional(),
      role: z.enum(Object.values(ROLES)).optional(),
    }),
  },
  changeRole: {
    params: z.object({ id: objectId }),
    body: z.object({ role: z.enum(Object.values(ROLES)) }).strict(),
  },
  changeStatus: {
    params: z.object({ id: objectId }),
    body: z.object({ isActive: z.boolean() }).strict(),
  },
  listAuditLogs: { query: z.object(pagination) },
};
