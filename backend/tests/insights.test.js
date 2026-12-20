import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import * as m from '../src/models/index.js';
import { csvCell, findHotspots, healthScore } from '../src/services/analytics.service.js';

const api = '/api/v1';
let auth, userId;

beforeAll(async () => {
  await connectDb(inject('mongoUri'), { retries: 1 });
  await Promise.all(Object.values(m).filter((x) => x.init).map((x) => x.init()));
});
beforeEach(async () => {
  await Promise.all(Object.values(m).filter((x) => x.deleteMany).map((x) => x.deleteMany({})));
  const res = await request(app).post(`${api}/auth/register`).set('X-CivicLoop-Client', 'web').send({ name: 'Test User', email: 'u@example.com', password: 'Sunrise123' });
  auth = { Authorization: `Bearer ${res.body.data.accessToken}` };
  userId = res.body.data.user.id;
});
afterAll(() => mongoose.disconnect());

describe('access control', () => {
  it.each(['/analytics', '/analytics/export', '/admin/settings', '/admin/categories'])('keeps residents out of %s', async (path) => {
    expect((await request(app).get(api + path).set(auth)).status).toBe(403);
  });
  it('serves public statistics without logging in', async () => {
    const res = await request(app).get(`${api}/public/stats`);
    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain('u@example.com');
  });
});

describe('analytics', () => {
  beforeEach(async () => {
    await m.User.updateOne({ _id: userId }, { role: 'admin' });
    const base = { reporter: userId, description: 'Description', category: new mongoose.Types.ObjectId(), subcategory: 'x', address: 'Road', occurredAt: new Date(), location: { type: 'Point', coordinates: [73.6, 22.7] } };
    await m.Complaint.create([{ ...base, title: 'Real one' }, { ...base, title: 'Demo one', isDemo: true }]);
  });
  it('excludes sample data by default', async () => {
    expect((await request(app).get(`${api}/analytics`).set(auth)).body.data.total).toBe(1);
    expect((await request(app).get(`${api}/analytics?includeDemo=true`).set(auth)).body.data.total).toBe(2);
  });
  it('exports CSV', async () => {
    const res = await request(app).get(`${api}/analytics/export`).set(auth);
    expect(res.headers['content-type']).toMatch(/text\/csv/);
    expect(res.text).toContain('Real one');
  });
});

describe('calculations', () => {
  it('neutralises spreadsheet formulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
  });
  it('does not score an area with too little data', () => {
    expect(healthScore({ total: 3 }).score).toBeNull();
  });
  it('gives 100 to an area with everything resolved and verified instantly', () => {
    expect(healthScore({ total: 10, unresolved: 0, overdue: 0, avgResolutionDays: 0, reopened: 0, resolved: 10, verified: 10 }).score).toBe(100);
  });
  it('flags a location with three reports in one category', () => {
    const c = { status: 'REPORTED', category: 'a', createdAt: new Date(), location: { coordinates: [73.6001, 22.7001] } };
    expect(findHotspots([c, c, c], () => 'Roads')).toHaveLength(1);
    expect(findHotspots([c, c], () => 'Roads')).toHaveLength(0);
  });
});
