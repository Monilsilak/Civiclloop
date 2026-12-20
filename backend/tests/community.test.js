import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import { runEscalation } from '../src/jobs/escalation.js';
import * as m from '../src/models/index.js';
import { scorePriority } from '../src/services/priority.service.js';

const api = '/api/v1';
let alice, bob, complaint;

async function makeUser(email) {
  const res = await request(app).post(`${api}/auth/register`).set('X-CivicLoop-Client', 'web').send({ name: 'Test User', email, password: 'Sunrise123' });
  return { id: res.body.data.user.id, auth: { Authorization: `Bearer ${res.body.data.accessToken}` } };
}
const comment = () => request(app).post(`${api}/complaints/${complaint._id}/comments`).set(bob.auth).send({ body: 'Same problem here' });

beforeAll(async () => {
  await connectDb(inject('mongoUri'), { retries: 1 });
  await Promise.all(Object.values(m).filter((x) => x.init).map((x) => x.init()));
});
beforeEach(async () => {
  await Promise.all(Object.values(m).filter((x) => x.deleteMany).map((x) => x.deleteMany({})));
  [alice, bob] = await Promise.all([makeUser('a@example.com'), makeUser('b@example.com')]);
  complaint = await m.Complaint.create({
    reporter: alice.id, followers: [alice.id], title: 'Dark street', description: 'No light at all', category: new mongoose.Types.ObjectId(),
    subcategory: 'Not working', address: 'Station Road', occurredAt: new Date(), location: { type: 'Point', coordinates: [73.6, 22.7] },
  });
});
afterAll(() => mongoose.disconnect());

describe('notification generation', () => {
  it('notifies followers of a new comment but not the author', async () => {
    expect((await comment()).status).toBe(201);
    expect(await m.Notification.countDocuments({ recipient: alice.id })).toBe(1);
    expect(await m.Notification.countDocuments({ recipient: bob.id })).toBe(0);
  });
  it('respects notification preferences', async () => {
    await m.User.updateOne({ _id: alice.id }, { 'notificationPrefs.comments': false });
    await comment();
    expect(await m.Notification.countDocuments()).toBe(0);
  });
});

describe('moderation', () => {
  it('accepts one flag per user and keeps residents out of the queue', async () => {
    const flag = () => request(app).post(`${api}/reports`).set(bob.auth).send({ targetType: 'Complaint', target: String(complaint._id), reason: 'This is spam' });
    expect((await flag()).status).toBe(201);
    expect((await flag()).status).toBe(409);
    expect((await request(app).get(`${api}/moderation/reports`).set(bob.auth)).status).toBe(403);
  });
});

describe('escalation', () => {
  const set = (status, hoursOverdue) => m.Complaint.updateOne({ _id: complaint._id }, { status, dueAt: new Date(Date.now() - hoursOverdue * 36e5) });
  it('escalates after the grace period', async () => {
    await set('APPROVED', 48);
    expect(await runEscalation()).toBe(1);
    expect((await m.ComplaintHistory.findOne({ toStatus: 'ESCALATED' })).actor).toBeNull();
  });
  it('waits during the grace period', async () => {
    await set('APPROVED', 2);
    expect(await runEscalation()).toBe(0);
  });
  it('leaves resolved complaints alone', async () => {
    await set('RESOLVED', 500);
    expect(await runEscalation()).toBe(0);
  });
});

describe('priority scoring', () => {
  const base = { safetyWeight: 3, categoryName: 'Roads', supporters: 0, ageDays: 0, repeats: 0, nearby: 0, overdue: false };
  const limits = { priorityHighScore: 55, priorityCriticalScore: 75 };
  it('is low for a new, unsupported, low-risk report', () => {
    expect(scorePriority(base, limits).level).toBe('LOW');
  });
  it('is critical when every factor is high, and explains why', () => {
    const r = scorePriority({ ...base, safetyWeight: 9, supporters: 7, ageDays: 15, repeats: 3, nearby: 6, overdue: true }, limits);
    expect(r.level).toBe('CRITICAL');
    expect(r.reasons).toHaveLength(6);
  });
});
