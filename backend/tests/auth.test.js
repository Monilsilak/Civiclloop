import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import { AuditLog, Session, User } from '../src/models/index.js';
import { outbox } from '../src/services/email.service.js';

const api = '/api/v1';
const creds = { name: 'Asha Patel', email: 'asha@example.com', password: 'Sunrise123' };
const post = (path, body = {}) => request(app).post(api + path).set('X-CivicLoop-Client', 'web').send(body);
const cookieOf = (res) => res.headers['set-cookie'][0].split(';')[0];
const bearer = (res) => ({ Authorization: `Bearer ${res.body.data.accessToken}` });
const register = (over = {}) => post('/auth/register', { ...creds, ...over });
const login = (over = {}) => post('/auth/login', { email: creds.email, password: creds.password, ...over });
const lastToken = () => outbox.at(-1).text.match(/#token=([\w-]+)/)[1];
const me = (res) => request(app).get(api + '/users/me').set(bearer(res));

beforeAll(async () => {
  await connectDb(inject('mongoUri'), { retries: 1 });
  await Promise.all([User.init(), Session.init(), AuditLog.init()]);
});
beforeEach(async () => {
  await Promise.all([User.deleteMany({}), Session.deleteMany({}), AuditLog.deleteMany({})]);
  outbox.length = 0;
});
afterAll(() => mongoose.disconnect());

describe('registration', () => {
  it('creates a resident and sets an httpOnly refresh cookie', async () => {
    const res = await register();
    expect(res.status).toBe(201);
    expect(res.body.data.user.role).toBe('resident');
    expect(res.headers['set-cookie'][0]).toMatch(/HttpOnly/);
  });
  it('stores a bcrypt hash and never returns it', async () => {
    const res = await register();
    const user = await User.findOne().select('+passwordHash');
    expect(user.passwordHash).toMatch(/^\$2[ab]\$/);
    expect(JSON.stringify(res.body)).not.toContain(user.passwordHash);
  });
  it('refuses self-assigned roles', async () => {
    const res = await register({ role: 'admin' });
    expect(res.status).toBe(400);
    expect(await User.countDocuments()).toBe(0);
  });
  it('rejects a duplicate email regardless of case', async () => {
    await register();
    expect((await register({ email: 'ASHA@example.com' })).status).toBe(409);
  });
  it.each([
    ['bad email', { email: 'nope' }],
    ['short password', { password: 'a1' }],
    ['no number', { password: 'onlyletters' }],
    ['password over 72 bytes', { password: 'a1'.repeat(40) }],
    ['missing name', { name: '' }],
  ])('rejects invalid data: %s', async (_l, over) => {
    expect((await register(over)).status).toBe(400);
  });
});

describe('login', () => {
  beforeEach(() => register());
  it('accepts correct credentials', async () => {
    expect((await login()).status).toBe(200);
  });
  it('gives the same error for a wrong password and an unknown email', async () => {
    const a = await login({ password: 'Wrong1234' });
    const b = await login({ email: 'ghost@example.com' });
    expect(a.status).toBe(401);
    expect(a.body).toEqual(b.body);
  });
  it('locks the account after 5 failures', async () => {
    for (let i = 0; i < 5; i++) await login({ password: 'Wrong1234' });
    expect((await login()).status).toBe(423);
  });
  it('blocks deactivated accounts', async () => {
    await User.updateOne({}, { isActive: false });
    expect((await login()).status).toBe(403);
  });
  it('rejects NoSQL operator injection', async () => {
    expect((await login({ email: { $ne: null } })).status).toBe(400);
  });
});

describe('sessions', () => {
  let session;
  const refresh = (cookie) => post('/auth/refresh').set('Cookie', cookie);
  beforeEach(async () => {
    session = await register();
  });
  it('rotates the refresh token', async () => {
    const res = await refresh(cookieOf(session));
    expect(res.status).toBe(200);
    expect(cookieOf(res)).not.toBe(cookieOf(session));
  });
  it('revokes the whole family when a used token is replayed', async () => {
    const first = await refresh(cookieOf(session));
    expect((await refresh(cookieOf(session))).status).toBe(401);
    expect((await refresh(cookieOf(first))).status).toBe(401);
  });
  it('logout invalidates the access token immediately', async () => {
    expect((await me(session)).status).toBe(200);
    await post('/auth/logout').set('Cookie', cookieOf(session));
    expect((await me(session)).status).toBe(401);
  });
  it('rejects cookie endpoints without the CSRF header', async () => {
    const res = await request(app).post(api + '/auth/refresh').set('Cookie', cookieOf(session));
    expect(res.status).toBe(403);
  });
  it('rejects cookie endpoints from a foreign origin', async () => {
    expect((await refresh(cookieOf(session)).set('Origin', 'https://evil.example')).status).toBe(403);
  });
});

describe('email verification and password reset', () => {
  let session;
  beforeEach(async () => {
    session = await register();
  });
  it('verifies with the emailed token, once', async () => {
    const token = lastToken();
    expect((await post('/auth/verify-email', { token })).status).toBe(200);
    expect((await me(session)).body.data.emailVerified).toBe(true);
    expect((await post('/auth/verify-email', { token })).status).toBe(400);
  });
  it('resets the password, revokes sessions and burns the token', async () => {
    await post('/auth/forgot-password', { email: creds.email });
    const token = lastToken();
    expect((await post('/auth/reset-password', { token, password: 'Moonrise456' })).status).toBe(200);
    expect((await me(session)).status).toBe(401);
    expect((await login({ password: 'Moonrise456' })).status).toBe(200);
    expect((await post('/auth/reset-password', { token, password: 'Another789' })).status).toBe(400);
  });
  it('rejects an expired reset token', async () => {
    await post('/auth/forgot-password', { email: creds.email });
    await User.updateOne({}, { resetExpires: new Date(Date.now() - 1000) });
    expect((await post('/auth/reset-password', { token: lastToken(), password: 'Moonrise456' })).status).toBe(400);
  });
  it('does not reveal whether an email is registered', async () => {
    const a = await post('/auth/forgot-password', { email: creds.email });
    const b = await post('/auth/forgot-password', { email: 'ghost@example.com' });
    expect([a.status, a.body]).toEqual([b.status, b.body]);
  });
});

describe('profile', () => {
  let session;
  const patch = (body) => request(app).patch(api + '/users/me').set(bearer(session)).send(body);
  beforeEach(async () => {
    session = await register();
  });
  it('updates allowed fields', async () => {
    const res = await patch({ name: 'Asha P.', phone: '+91 98765 43210' });
    expect(res.body.data.name).toBe('Asha P.');
  });
  it('refuses role changes through profile editing', async () => {
    expect((await patch({ role: 'admin' })).status).toBe(400);
  });
  it('requires the current password to change the password', async () => {
    const res = await post('/users/me/password', { currentPassword: 'nope', newPassword: 'Moonrise456' }).set(bearer(session));
    expect(res.status).toBe(400);
  });
  it('password change logs out existing sessions', async () => {
    const res = await post('/users/me/password', { currentPassword: creds.password, newPassword: 'Moonrise456' }).set(bearer(session));
    expect(res.status).toBe(200);
    expect((await me(session)).status).toBe(401);
  });
  it('deactivates with password confirmation', async () => {
    expect((await post('/users/me/deactivate', { password: creds.password }).set(bearer(session))).status).toBe(200);
    expect((await login()).status).toBe(403);
  });
});

describe('authorization', () => {
  let resident, admin, residentId;
  const as = (session, method, path) => request(app)[method](api + path).set(bearer(session));
  beforeEach(async () => {
    resident = await register();
    residentId = resident.body.data.user.id;
    await register({ email: 'admin@example.com' });
    await User.updateOne({ email: 'admin@example.com' }, { role: 'admin' });
    admin = await login({ email: 'admin@example.com' });
  });
  it('requires a token', async () => {
    expect((await request(app).get(api + '/admin/users')).status).toBe(401);
  });
  it('rejects a forged token', async () => {
    expect((await request(app).get(api + '/users/me').set('Authorization', 'Bearer x.y.z')).status).toBe(401);
  });
  it.each(['resident', 'field_worker', 'community_manager'])('keeps %s out of admin endpoints', async (role) => {
    await User.updateOne({ _id: residentId }, { role });
    expect((await as(resident, 'get', '/admin/users')).status).toBe(403);
    expect((await as(resident, 'get', '/admin/audit-logs')).status).toBe(403);
  });
  it('lets an admin list and search users', async () => {
    const res = await as(admin, 'get', '/admin/users?search=asha@');
    expect(res.body.meta.total).toBe(1);
  });
  it('lets an admin grant a role, revokes old sessions and writes an audit log', async () => {
    const res = await as(admin, 'patch', `/admin/users/${residentId}/role`).send({ role: 'field_worker' });
    expect(res.body.data.role).toBe('field_worker');
    expect((await me(resident)).status).toBe(401);
    expect(await AuditLog.countDocuments({ action: 'user.role_changed' })).toBe(1);
  });
  it('stops an admin from demoting themselves', async () => {
    const res = await as(admin, 'patch', `/admin/users/${admin.body.data.user.id}/role`).send({ role: 'resident' });
    expect(res.status).toBe(409);
  });
  it('lets an admin deactivate a user', async () => {
    const res = await as(admin, 'patch', `/admin/users/${residentId}/status`).send({ isActive: false });
    expect(res.status).toBe(200);
    expect((await me(resident)).status).toBe(401);
  });
});

describe('database failure', () => {
  it('returns 503 from the API and /health while disconnected', async () => {
    await mongoose.disconnect();
    expect((await login()).status).toBe(503);
    expect((await request(app).get('/health')).status).toBe(503);
    await connectDb(inject('mongoUri'), { retries: 1 });
  });
});
