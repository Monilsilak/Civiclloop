import * as auth from '../services/auth.service.js';
import * as tokens from '../services/token.service.js';
import { audit } from '../services/audit.service.js';
import { ok } from '../utils/response.js';

export async function register(req, res) {
  const user = await auth.register(req.valid.body);
  ok(res, await tokens.startSession(res, user), { status: 201 });
}

export async function login(req, res) {
  const { email, password } = req.valid.body;
  const user = await auth.authenticate(email, password);
  ok(res, await tokens.startSession(res, user));
}

export async function refresh(req, res) {
  try {
    ok(res, await tokens.rotateSession(res, req.cookies[tokens.REFRESH_COOKIE]));
  } catch (err) {
    if (err.status === 401) tokens.clearRefreshCookie(res);
    throw err;
  }
}

export async function logout(req, res) {
  await tokens.endSession(req.cookies[tokens.REFRESH_COOKIE]);
  tokens.clearRefreshCookie(res);
  ok(res);
}

export async function verifyEmail(req, res) {
  await auth.verifyEmail(req.valid.body.token);
  ok(res);
}

export async function resendVerification(req, res) {
  await auth.resendVerification(req.user);
  ok(res);
}

export async function forgotPassword(req, res) {
  await auth.requestPasswordReset(req.valid.body.email);
  // Identical response whether or not the address is registered.
  ok(res);
}

export async function resetPassword(req, res) {
  const user = await auth.resetPassword(req.valid.body.token, req.valid.body.password);
  await audit(req, 'auth.password_reset', 'User', user._id);
  tokens.clearRefreshCookie(res);
  ok(res);
}
