import mongoose from 'mongoose';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import * as m from '../src/models/index.js';
import { ensureDefaultCategories } from '../src/services/category.service.js';

const api = '/api/v1';
let resident, other, worker, manager, complaint, photo;

async function makeUser(email, role) {
  const res = await request(app).post(`${api}/auth/register`).set('X-CivicLoop-Client', 'web').send({ name: 'Test User', email, password: 'Sunrise123' });
  await m.User.updateOne({ _id: res.body.data.user.id }, { role });
  return { id: res.body.data.user.id, auth: { Authorization: `Bearer ${res.body.data.accessToken}` } };
}
const post = (user, path, body = {}) => request(app).post(api + path).set(user.auth).send(body);
const status = (to, explanation = 'Because it is needed') => post(manager, `/complaints/${complaint.id}/status`, { to, explanation });
const assign = () => post(manager, `/complaints/${complaint.id}/assign`, { workerId: worker.id });
const current = async () => (await m.Complaint.findById(complaint.id)).status;

async function toInProgress() {
  await status('UNDER_REVIEW');
  await status('APPROVED');
  const id = (await assign()).body.data.id;
  await post(worker, `/assignments/${id}/respond`, { accept: true });
  await post(worker, `/assignments/${id}/start`);
  return id;
}
const complete = (id, withPhoto = true) => {
  const req = request(app).post(`${api}/assignments/${id}/complete`).set(worker.auth).field('resolutionDescription', 'Filled and levelled the pothole');
  return withPhoto ? req.attach('images', photo, 'after.png') : req;
};

beforeAll(async () => {
  await connectDb(inject('mongoUri'), { retries: 1 });
  await Promise.all(Object.values(m).filter((x) => x.init).map((x) => x.init()));
  photo = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#888' } }).png().toBuffer();
});
beforeEach(async () => {
  await Promise.all(Object.values(m).filter((x) => x.deleteMany).map((x) => x.deleteMany({})));
  await ensureDefaultCategories();
  [resident, other, worker, manager] = await Promise.all([
    makeUser('r@example.com', 'resident'), makeUser('o@example.com', 'resident'),
    makeUser('w@example.com', 'field_worker'), makeUser('m@example.com', 'community_manager'),
  ]);
  const category = await m.Category.findOne({ slug: 'roads' });
  const doc = await m.Complaint.create({
    reporter: resident.id, title: 'Pothole', description: 'A deep pothole', category: category._id, subcategory: 'Pothole',
    address: 'Station Road', occurredAt: new Date(), location: { type: 'Point', coordinates: [73.6, 22.7] },
  });
  complaint = { id: String(doc._id) };
});
afterAll(() => mongoose.disconnect());

describe('transitions', () => {
  it('blocks residents from changing status', async () => {
    expect((await post(resident, `/complaints/${complaint.id}/status`, { to: 'UNDER_REVIEW' })).status).toBe(403);
  });
  it('blocks skipping steps', async () => {
    expect((await status('RESOLVED')).status).toBe(409);
  });
  it('requires an explanation to reject', async () => {
    expect((await status('REJECTED', '')).status).toBe(400);
  });
  it('records who moved the complaint', async () => {
    await status('UNDER_REVIEW');
    const h = await m.ComplaintHistory.findOne({ toStatus: 'UNDER_REVIEW' });
    expect(h.fromStatus).toBe('REPORTED');
    expect(String(h.actor)).toBe(manager.id);
  });
  it('keeps a manager out of areas they do not manage', async () => {
    const area = await m.Area.create({ name: 'North', city: 'Godhra' });
    await m.Complaint.updateOne({ _id: complaint.id }, { area: area._id });
    expect((await status('UNDER_REVIEW')).status).toBe(403);
  });
});

describe('assignments', () => {
  it('runs accept, start, complete', async () => {
    const id = await toInProgress();
    expect((await complete(id)).status).toBe(200);
    expect(await current()).toBe('RESOLUTION_SUBMITTED');
  });
  it('requires photo evidence', async () => {
    const id = await toInProgress();
    const res = await complete(id, false);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('EVIDENCE_REQUIRED');
  });
  it('returns a declined job to APPROVED', async () => {
    await status('UNDER_REVIEW');
    await status('APPROVED');
    const id = (await assign()).body.data.id;
    expect((await post(worker, `/assignments/${id}/respond`, { accept: false, reason: 'On leave' })).status).toBe(200);
    expect(await current()).toBe('APPROVED');
  });
  it('cancels the active assignment on escalation', async () => {
    const id = await toInProgress();
    await status('ESCALATED');
    expect((await m.Assignment.findById(id)).status).toBe('CANCELLED');
  });
});

describe('verification', () => {
  const vote = (user, decision, comment = 'Still broken') => post(user, `/complaints/${complaint.id}/verify`, { decision, comment });
  beforeEach(async () => {
    await complete(await toInProgress());
    await status('COMMUNITY_VERIFICATION');
  });
  it('resolves when the reporter confirms', async () => {
    expect((await vote(resident, 'CONFIRM')).status).toBe(200);
    expect(await current()).toBe('RESOLVED');
  });
  it('reopens when the reporter disputes', async () => {
    await vote(resident, 'DISPUTE');
    expect(await current()).toBe('REOPENED');
  });
  it('refuses residents who are unrelated to the complaint', async () => {
    expect((await vote(other, 'CONFIRM')).status).toBe(403);
  });
  it('does not resolve on a single supporter confirmation', async () => {
    await m.Complaint.updateOne({ _id: complaint.id }, { $addToSet: { supporters: other.id } });
    await vote(other, 'CONFIRM');
    expect(await current()).toBe('COMMUNITY_VERIFICATION');
    expect((await vote(other, 'CONFIRM')).status).toBe(409);
  });
  it('lets the reporter request reopening after resolution', async () => {
    await vote(resident, 'CONFIRM');
    expect((await post(resident, `/complaints/${complaint.id}/reopen`, { reason: 'It broke again' })).status).toBe(200);
  });
});
