import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Session, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

export async function requireAuth(req, _res, next) {
  const unauthorized = new ApiError(401, 'UNAUTHENTICATED', 'Please log in to continue.');
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized;

  let payload;
  try {
    payload = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'] });
  } catch {
    throw unauthorized;
  }

  // Role and status are read from the database, never trusted from the token,
  // so demotion, deactivation and logout take effect immediately.
  const [user, session] = await Promise.all([
    User.findById(payload.sub),
    Session.exists({ family: payload.fam }),
  ]);
  if (!user || !session || !user.isActive || user.tokenVersion !== payload.tv) throw unauthorized;
  req.user = user;
  next();
}

export const requireRole = (...roles) => (req, _res, next) => {
  if (!roles.includes(req.user.role)) throw new ApiError(403, 'FORBIDDEN', 'You do not have permission to do that.');
  next();
};
