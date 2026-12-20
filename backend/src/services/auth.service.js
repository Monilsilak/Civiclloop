import bcrypt from 'bcrypt';
import { env } from '../config/env.js';
import { User } from '../models/index.js';
import { ApiError } from '../utils/ApiError.js';
import { sendPasswordResetEmail, sendVerificationEmail } from './email.service.js';
import { randomToken, revokeAllSessions, sha256 } from './token.service.js';

const MAX_FAILED_LOGINS = 5;
const LOCK_MS = 15 * 60 * 1000;

// Compared against when the email is unknown, so both paths take similar time.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', env.BCRYPT_ROUNDS);

export const hashPassword = (plain) => bcrypt.hash(plain, env.BCRYPT_ROUNDS);

export async function register({ name, email, password }) {
  if (await User.exists({ email })) throw new ApiError(409, 'EMAIL_TAKEN', 'An account with this email already exists.');
  const token = randomToken();
  // Fields are listed explicitly. `role` can never come from the request.
  const user = await User.create({
    name,
    email,
    passwordHash: await hashPassword(password),
    emailVerifyTokenHash: sha256(token),
    emailVerifyExpires: new Date(Date.now() + 864e5),
  });
  sendVerificationEmail(email, token);
  return user;
}

export async function authenticate(email, password) {
  const invalid = new ApiError(401, 'INVALID_CREDENTIALS', 'Incorrect email or password.');
  const user = await User.findOne({ email }).select('+passwordHash +failedLogins +lockedUntil');
  if (!user) {
    await bcrypt.compare(password, DUMMY_HASH);
    throw invalid;
  }
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new ApiError(423, 'ACCOUNT_LOCKED', 'Too many failed attempts. Try again in 15 minutes.');
  }
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    const updated = await User.findByIdAndUpdate(user._id, { $inc: { failedLogins: 1 } }, { new: true }).select('+failedLogins');
    if (updated.failedLogins >= MAX_FAILED_LOGINS) {
      await User.updateOne({ _id: user._id }, { failedLogins: 0, lockedUntil: new Date(Date.now() + LOCK_MS) });
    }
    throw invalid;
  }
  if (!user.isActive) throw new ApiError(403, 'ACCOUNT_DEACTIVATED', 'This account is deactivated. Contact an administrator.');
  if (user.failedLogins || user.lockedUntil) {
    await User.updateOne({ _id: user._id }, { $set: { failedLogins: 0 }, $unset: { lockedUntil: 1 } });
  }
  return user;
}

export async function verifyEmail(token) {
  const user = await User.findOneAndUpdate(
    { emailVerifyTokenHash: sha256(token), emailVerifyExpires: mongooseGt(new Date()) },
    { $set: { emailVerifiedAt: new Date() }, $unset: { emailVerifyTokenHash: 1, emailVerifyExpires: 1 } },
  );
  if (!user) throw new ApiError(400, 'INVALID_TOKEN', 'This verification link is invalid or has expired.');
}

export async function resendVerification(user) {
  if (user.emailVerifiedAt) return;
  const token = randomToken();
  await User.updateOne({ _id: user._id }, { emailVerifyTokenHash: sha256(token), emailVerifyExpires: new Date(Date.now() + 864e5) });
  sendVerificationEmail(user.email, token);
}

export async function requestPasswordReset(email) {
  const token = randomToken();
  const user = await User.findOneAndUpdate(
    { email, isActive: true },
    { resetTokenHash: sha256(token), resetExpires: new Date(Date.now() + 30 * 60 * 1000) },
  );
  if (user) sendPasswordResetEmail(email, token);
}

export async function resetPassword(token, password) {
  // Matching and unsetting in one operation makes the token single-use.
  const user = await User.findOneAndUpdate(
    { resetTokenHash: sha256(token), resetExpires: mongooseGt(new Date()), isActive: true },
    {
      $set: { passwordHash: await hashPassword(password), failedLogins: 0 },
      $unset: { resetTokenHash: 1, resetExpires: 1, lockedUntil: 1 },
    },
  );
  if (!user) throw new ApiError(400, 'INVALID_TOKEN', 'This reset link is invalid or has expired.');
  await revokeAllSessions(user._id);
  return user;
}

export async function verifyPassword(userId, password) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new ApiError(400, 'WRONG_PASSWORD', 'Your current password is incorrect.');
  }
}

// `sanitizeFilter` is on globally, so operators written by us must be marked trusted.
import mongoose from 'mongoose';
function mongooseGt(value) {
  return mongoose.trusted({ $gt: value });
}
