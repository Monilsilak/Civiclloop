import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';

const limiter = (windowMin, limit) =>
  rateLimit({
    windowMs: windowMin * 60 * 1000,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => env.isTest,
    handler: (_req, _res, next) => next(new ApiError(429, 'RATE_LIMITED', 'Too many requests. Please try again later.')),
  });

export const apiLimiter = limiter(15, 600);
export const credentialLimiter = limiter(15, 20);
export const emailLimiter = limiter(60, 8);

/**
 * CSRF protection for the endpoints that read or set the refresh cookie.
 * A custom header forces a CORS preflight, which only allow-listed origins pass;
 * the Origin check is a second, independent layer.
 */
export function csrfGuard(req, _res, next) {
  const origin = req.headers.origin;
  if (req.headers['x-civicloop-client'] !== 'web' || (origin && !env.origins.includes(origin))) {
    throw new ApiError(403, 'CSRF_REJECTED', 'Request origin could not be verified.');
  }
  next();
}
