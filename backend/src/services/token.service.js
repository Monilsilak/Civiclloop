import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { Session, User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';

export const REFRESH_COOKIE = 'civicloop_refresh';

export const randomToken = () => crypto.randomBytes(32).toString('base64url');
export const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

const cookieOptions = () => ({
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: env.COOKIE_SAMESITE,
  domain: env.COOKIE_DOMAIN,
  path: '/api/v1/auth',
});

export function clearRefreshCookie(res) {
  res.clearCookie(REFRESH_COOKIE, cookieOptions());
}

async function issue(res, user, family) {
  const refresh = randomToken();
  const maxAge = env.REFRESH_TOKEN_DAYS * 864e5;
  await Session.create({
    user: user._id,
    family,
    tokenHash: sha256(refresh),
    tokenVersion: user.tokenVersion,
    expiresAt: new Date(Date.now() + maxAge),
  });
  res.cookie(REFRESH_COOKIE, refresh, { ...cookieOptions(), maxAge });
  const accessToken = jwt.sign(
    { sub: String(user._id), tv: user.tokenVersion, fam: family },
    env.JWT_ACCESS_SECRET,
    { expiresIn: env.ACCESS_TOKEN_TTL, algorithm: 'HS256' },
  );
  return { accessToken, user: user.toPrivateProfile() };
}

export const startSession = (res, user) => issue(res, user, crypto.randomUUID());

export async function rotateSession(res, rawToken) {
  const invalid = new ApiError(401, 'INVALID_SESSION', 'Your session has expired. Please log in again.');
  if (!rawToken) throw invalid;
  const tokenHash = sha256(rawToken);

  // Atomically claim the token, so two parallel requests cannot both rotate it.
  const session = await Session.findOneAndUpdate({ tokenHash, usedAt: null }, { usedAt: new Date() });
  if (!session) {
    // A token that exists but was already used has been replayed: kill the whole family.
    const replayed = await Session.findOne({ tokenHash });
    if (replayed) await Session.deleteMany({ family: replayed.family });
    throw invalid;
  }
  if (session.expiresAt <= new Date()) throw invalid;

  const user = await User.findById(session.user);
  if (!user || !user.isActive || user.tokenVersion !== session.tokenVersion) {
    await Session.deleteMany({ family: session.family });
    throw invalid;
  }
  return issue(res, user, session.family);
}

export async function endSession(rawToken) {
  if (!rawToken) return;
  const session = await Session.findOne({ tokenHash: sha256(rawToken) });
  if (session) await Session.deleteMany({ family: session.family });
}

/** Invalidate all access and refresh tokens belonging to a user. */
export async function revokeAllSessions(userId) {
  await User.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
  await Session.deleteMany({ user: userId });
}
