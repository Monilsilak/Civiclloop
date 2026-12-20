import mongoose from 'mongoose';
import { logger } from '../config/logger.js';
import { ApiError } from '../utils/ApiError.js';

export function notFound(req, _res, next) {
  next(new ApiError(404, 'NOT_FOUND', `No route for ${req.method} ${req.path}`));
}

function normalize(err) {
  if (err instanceof ApiError) return err;
  if (err.type === 'entity.parse.failed') return new ApiError(400, 'INVALID_JSON', 'Malformed JSON body.');
  if (err.type === 'entity.too.large') return new ApiError(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large.');
  if (err.code === 11000) return new ApiError(409, 'CONFLICT', 'That record already exists.');
  if (err instanceof mongoose.Error.ValidationError) return new ApiError(400, 'VALIDATION_ERROR', err.message);
  if (/^Mongo(oseServerSelection|Network|ServerSelection|NotConnected)/.test(err.name)) {
    return new ApiError(503, 'DATABASE_UNAVAILABLE', 'The service is temporarily unavailable. Please try again.');
  }
  return null;
}

export function errorHandler(err, req, res, _next) {
  const known = normalize(err);
  if (!known) logger.error({ err, path: req.path }, 'Unhandled error');
  const e = known ?? new ApiError(500, 'INTERNAL_ERROR', 'Something went wrong on our side.');
  res.status(e.status).json({
    success: false,
    error: { code: e.code, message: e.message, ...(e.details && { details: e.details }) },
  });
}
