import mongoose from 'mongoose';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { app } from '../src/app.js';
import { connectDb } from '../src/config/db.js';
import * as m from '../src/models/index.js';
import { ensureDefaultCategories } from '../src/services/category.service.js';
import { similarity } from '../src/services/duplicate.service.js';

const api = '/api/v1';
let alice, bob, category, photo;

async function makeUser(email) {
  const res = await request(app).post(`${api}/auth/register`).set('X-CivicLoop-Client', 'web').send({ name: 'Test User', email, password: 'Sunrise123' });
  return { id: res.body.data.user.id, auth: { Authorization: `Bearer ${res.body.data.accessToken}` } };
}
function submit(user, over = {}, file = photo, filename = 'p.png') {
  const fields = {
    title: 'Large pothole on main road', description: 'A deep pothole is damaging vehicles every day',
    category: String(category._id), subcategory: 'Pothole', address: 'Station Road', landmark: 'Bus stand',
    lng: '73.61', lat: '22.77', occurredAt: new Date().toISOString(), idempotencyKey: randomUUID(), ...over,
  };
  let req = request(app).post(`${api}/complaints`).set(user.auth);
  for (const [k, v] of Object.entries(fields)) req = req.field(k, v);
  return file ? req.attach('images', file, filename) : req;
}

beforeAll(async () => {
  await connectDb(inject('mongoUri'), { retries: 1 });
  await Promise.all(Object.values(m).filter((x) => x.init).map((x) => x.init()));
  photo = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#888' } }).png().toBuffer();
});
beforeEach(async () => {
  await Promise.all(Object.values(m).filter((x) => x.deleteMany).map((x) => x.deleteMany({})));
  await ensureDefaultCategories();
  category = await m.Category.findOne({ slug: 'roads' });
  [alice, bob] = await Promise.all([makeUser('alice@example.com'), makeUser('bob@example.com')]);
});
afterAll(() => mongoose.disconnect());

describe('complaint creation', () => {
  it('creates a complaint with a history entry', async () => {
    const res = await submit(alice);
    expect(res.status).toBe(201);
    expect(res.body.data.status).toBe('REPORTED');
    expect(await m.ComplaintHistory.countDocuments()).toBe(1);
  });
  it('requires a photo', async () => {
    expect((await submit(alice, {}, null)).status).toBe(400);
  });
  it('rejects a non-image disguised as a PNG', async () => {
    const res = await submit(alice, {}, Buffer.from('<script>alert(1)</script>'));
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_IMAGE');
  });
  it('rejects a disallowed file type', async () => {
    expect((await submit(alice, {}, Buffer.from('x'), 'x.txt')).status).toBe(400);
  });
  it('rejects invalid coordinates', async () => {
    expect((await submit(alice, { lat: '999' })).status).toBe(400);
  });
  it('is idempotent when the same submission is retried', async () => {
    const idempotencyKey = randomUUID();
    const a = await submit(alice, { idempotencyKey });
    const b = await submit(alice, { idempotencyKey });
    expect(b.status).toBe(200);
    expect(b.body.data.id).toBe(a.body.data.id);
    expect(await m.Complaint.countDocuments()).toBe(1);
  });
});

describe('complaint updates', () => {
  let id;
  const patch = (user) => request(app).patch(`${api}/complaints/${id}`).set(user.auth).send({ title: 'Updated pothole title' });
  beforeEach(async () => {
    id = (await submit(alice)).body.data.id;
  });
  it('lets the owner edit while REPORTED', async () => {
    expect((await patch(alice)).status).toBe(200);
  });
  it('stops another resident from editing', async () => {
    expect((await patch(bob)).status).toBe(403);
  });
  it('locks editing once review has started', async () => {
    await m.Complaint.updateOne({ _id: id }, { status: 'UNDER_REVIEW' });
    expect((await patch(alice)).status).toBe(409);
  });
  it('counts a supporter only once', async () => {
    const support = () => request(app).put(`${api}/complaints/${id}/support`).set(bob.auth);
    await support();
    expect((await support()).body.data.supporterCount).toBe(1);
  });
  it('hides hidden complaints from residents', async () => {
    await m.Complaint.updateOne({ _id: id }, { isHidden: true });
    expect((await request(app).get(`${api}/complaints/${id}`).set(bob.auth)).status).toBe(404);
  });
});

describe('duplicate detection', () => {
  const check = (over = {}) => request(app).post(`${api}/complaints/duplicates`).set(bob.auth)
    .send({ category: String(category._id), lng: 73.6101, lat: 22.7701, title: 'pothole main road', description: '', ...over });
  beforeEach(() => submit(alice));
  it('finds a nearby open complaint in the same category', async () => {
    expect((await check()).body.data).toHaveLength(1);
  });
  it('ignores complaints that are far away', async () => {
    expect((await check({ lat: 22.9 })).body.data).toHaveLength(0);
  });
  it('ignores resolved complaints', async () => {
    await m.Complaint.updateMany({}, { status: 'RESOLVED' });
    expect((await check()).body.data).toHaveLength(0);
  });
  it('scores text similarity', () => {
    expect(similarity('broken streetlight', 'broken streetlight')).toBe(1);
    expect(similarity('broken streetlight', 'garbage overflow')).toBe(0);
  });
});
