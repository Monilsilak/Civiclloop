/**
 * Sample data that walks through every workflow in CivicLoop.
 * Everything it creates is marked as sample data, and it can be removed again.
 *
 *   npm run seed                    sample data (replaces an earlier seed)
 *   npm run seed -- --with-admin    also creates a demo administrator
 *   npm run seed -- --clear         removes all sample data
 *
 * Refuses to run with NODE_ENV=production.
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import sharp from 'sharp';
import { connectDb } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import * as m from '../src/models/index.js';
import { hashPassword } from '../src/services/auth.service.js';
import { ensureDefaultCategories } from '../src/services/category.service.js';
import { recomputePriority } from '../src/services/priority.service.js';

if (env.isProd) {
  console.error('Refusing to seed sample data with NODE_ENV=production.');
  process.exit(1);
}

const t = mongoose.trusted;
const PASSWORD = process.env.SEED_PASSWORD || 'Demo12345';
const WITH_ADMIN = process.argv.includes('--with-admin');
const CLEAR_ONLY = process.argv.includes('--clear');
const DOMAIN = 'demo.civicloop.test';
const ago = (days) => new Date(Date.now() - days * 864e5);
const USE_IMAGES = env.STORAGE_DRIVER === 'local';

// ---------------------------------------------------------------- sample images
async function photo(label, color) {
  if (!USE_IMAGES) return null;
  const key = `seed-${crypto.randomBytes(5).toString('hex')}.webp`;
  await fs.mkdir(env.UPLOAD_DIR, { recursive: true });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="100%" height="100%" fill="${color}"/><text x="400" y="290" font-size="44" fill="white" text-anchor="middle" font-family="sans-serif">${label}</text><text x="400" y="350" font-size="26" fill="white" text-anchor="middle" font-family="sans-serif">Sample photo</text></svg>`;
  await sharp(Buffer.from(svg)).webp({ quality: 80 }).toFile(path.join(env.UPLOAD_DIR, key));
  return { url: `${env.PUBLIC_API_URL.replace(/\/$/, '')}/uploads/${key}`, storageKey: key, alt: `Sample photo: ${label}` };
}
const photos = async (label, color, n = 1) =>
  (await Promise.all(Array.from({ length: n }, (_, i) => photo(`${label} ${i + 1}`, color)))).filter(Boolean);

// ---------------------------------------------------------------- clearing
async function clear() {
  const users = await m.User.find({ isDemo: true }).distinct('_id');
  const complaints = await m.Complaint.find({ isDemo: true }).distinct('_id');
  const comments = await m.Comment.find({ complaint: t({ $in: complaints }) }).distinct('_id');
  const linked = { complaint: t({ $in: complaints }) };
  await Promise.all([
    m.Assignment.deleteMany(linked), m.ComplaintHistory.deleteMany(linked), m.Verification.deleteMany(linked),
    m.Comment.deleteMany(linked), m.Notification.deleteMany({ isDemo: true }),
    m.Report.deleteMany({ target: t({ $in: [...complaints, ...comments] }) }),
    m.Report.deleteMany({ reporter: t({ $in: users }) }),
    m.Session.deleteMany({ user: t({ $in: users }) }),
    m.AuditLog.deleteMany({ action: /^sample\./ }),
    m.Area.deleteMany({ isDemo: true }), m.Department.deleteMany({ isDemo: true }),
  ]);
  await m.Complaint.deleteMany({ isDemo: true });
  await m.User.deleteMany({ isDemo: true });
  try {
    for (const f of await fs.readdir(env.UPLOAD_DIR)) if (f.startsWith('seed-')) await fs.unlink(path.join(env.UPLOAD_DIR, f));
  } catch { /* no upload folder */ }
}

// ---------------------------------------------------------------- the story
const FLOW = ['REPORTED', 'UNDER_REVIEW', 'APPROVED', 'ASSIGNED', 'IN_PROGRESS', 'RESOLUTION_SUBMITTED', 'COMMUNITY_VERIFICATION', 'RESOLVED'];
const upto = (status, extra = []) => [...FLOW.slice(0, FLOW.indexOf(status) + 1), ...extra];
const A = [73.6143, 22.7788]; // Area A centre
const B = [73.629, 22.765]; // Area B centre
const near = ([lng, lat], dx, dy) => [lng + dx, lat + dy];
const HOT = near(A, 0.0007, 0.0007);

// r = resident index, w = worker index. `votes` are residents responding to the resolution.
const COMPLAINTS = [
  // Three potholes at one spot: shows up as a recurring hotspot.
  { key: 'hot1', title: 'Pothole outside the bus stand', cat: 'roads', area: 'A', r: 0, age: 25, at: HOT, path: upto('UNDER_REVIEW'), sup: [1, 2, 3], landmark: 'Bus stand' },
  { key: 'hot2', title: 'Deep pothole near the same bus stand', cat: 'roads', area: 'A', r: 2, age: 10, at: HOT, path: upto('APPROVED'), sup: [4], landmark: 'Bus stand' },
  { key: 'hot3', title: 'Pothole growing wider again', cat: 'roads', area: 'A', r: 3, age: 2, at: HOT, path: upto('REPORTED'), landmark: 'Bus stand' },
  // One of each lifecycle status.
  { key: 'dup', title: 'Pothole by the bus stand (same one?)', cat: 'roads', area: 'A', r: 1, age: 4, at: near(HOT, 0.0001, 0.0001), path: ['REPORTED', 'DUPLICATE'], dupOf: 'hot1', landmark: 'Bus stand' },
  { key: 'reported', title: 'Garbage not collected for four days', cat: 'garbage', area: 'A', r: 0, age: 0.3, at: near(A, -0.004, 0.003), path: upto('REPORTED'), landmark: 'Temple lane' },
  { key: 'review', title: 'Streetlight flickering on Market Road', cat: 'streetlights', area: 'A', r: 1, age: 1, at: near(A, 0.004, -0.003), path: upto('UNDER_REVIEW'), landmark: 'Market Road' },
  { key: 'approved', title: 'No water supply since Monday', cat: 'water', area: 'B', r: 2, age: 3, at: near(B, 0.002, 0.001), sup: [3, 4], path: upto('ASSIGNED', ['APPROVED']), landmark: 'Water tank',
    assign: [{ w: 2, status: 'REJECTED', reason: 'On leave this week' }] },
  { key: 'assigned', title: 'Blocked drain flooding the lane', cat: 'drainage', area: 'B', r: 3, age: 30, at: near(B, -0.003, 0.002), sup: [2, 4], path: upto('ASSIGNED'), landmark: 'School gate',
    assign: [{ w: 0, status: 'PENDING' }] }, // overdue: the hourly job will escalate it
  { key: 'progress', title: 'Large pothole damaging vehicles', cat: 'roads', area: 'A', r: 0, age: 6, at: near(A, 0.006, 0.004), sup: [1], path: upto('IN_PROGRESS'), landmark: 'Petrol pump',
    assign: [{ w: 0, status: 'ACCEPTED', notes: ['Reached the site. Marking the area.', 'Asphalt ordered, work starts tomorrow.'], before: true }] },
  { key: 'submitted', title: 'Overflowing bins at the market', cat: 'garbage', area: 'A', r: 1, age: 5, at: near(A, -0.006, -0.002), path: upto('RESOLUTION_SUBMITTED'), landmark: 'Vegetable market',
    assign: [{ w: 1, status: 'COMPLETED', notes: ['Bins emptied and washed.'], before: true, after: true, done: 'Cleared all four bins, washed the area and asked the market committee to add a fifth bin.' }] },
  { key: 'verify', title: 'Streetlight pole leaning dangerously', cat: 'streetlights', area: 'B', r: 2, age: 8, at: near(B, 0.004, -0.002), sup: [3, 4], path: upto('COMMUNITY_VERIFICATION'), landmark: 'Temple road',
    assign: [{ w: 1, status: 'COMPLETED', notes: ['Pole straightened and re-cemented.'], before: true, after: true, done: 'Straightened the pole, poured a new concrete base and checked the wiring.' }],
    votes: [{ r: 3, decision: 'CONFIRM', comment: 'Looks straight and the light works.' }] }, // 1 of 3 confirmations
  { key: 'resolved', title: 'Cracked road near the library', cat: 'roads', area: 'A', r: 4, age: 20, at: near(A, -0.002, -0.006), path: upto('RESOLVED'), landmark: 'Library',
    assign: [{ w: 0, status: 'COMPLETED', notes: ['Cracks sealed.'], before: true, after: true, done: 'Cleaned and sealed the cracks and resurfaced a 5 m section.' }],
    votes: [{ r: 4, decision: 'CONFIRM', comment: 'Fixed, thank you.' }] },
  { key: 'closed', title: 'Water leakage from the main pipe', cat: 'water', area: 'A', r: 1, age: 40, at: near(A, 0.008, 0.001), path: upto('RESOLVED', ['CLOSED']), landmark: 'Pump house',
    assign: [{ w: 2, status: 'COMPLETED', notes: ['Pipe joint replaced.'], before: true, after: true, done: 'Replaced the corroded joint and pressure-tested the line.' }],
    votes: [{ r: 1, decision: 'CONFIRM', comment: '' }] },
  { key: 'rejected', title: 'Broken fence inside a private compound', cat: 'public-property', area: 'B', r: 3, age: 9, at: near(B, 0.006, 0.003), path: ['REPORTED', 'UNDER_REVIEW', 'REJECTED'], reason: 'This is private property, so it is not a public asset the municipality maintains.', landmark: 'Housing society' },
  { key: 'escalated', title: 'Sewage overflowing onto the street', cat: 'sanitation', area: 'B', r: 2, age: 15, at: near(B, -0.006, -0.003), sup: [3, 4, 1], path: upto('IN_PROGRESS', ['ESCALATED']), landmark: 'Community hall',
    assign: [{ w: 1, status: 'CANCELLED', notes: ['Needs a suction truck we do not have.'], before: true }] },
  { key: 'reopened', title: 'Illegal dumping behind the school', cat: 'illegal-dumping', area: 'A', r: 0, age: 18, at: near(A, 0.001, 0.008), sup: [1, 2], path: upto('COMMUNITY_VERIFICATION', ['REOPENED']), landmark: 'School back gate',
    assign: [{ w: 1, status: 'COMPLETED', notes: ['Debris removed.'], before: true, after: true, done: 'Removed the dumped debris and placed a no-dumping sign.' }],
    votes: [{ r: 0, decision: 'DISPUTE', comment: 'Half of the rubble is still there, and new bags have been dumped.' }] },
  { key: 'spam', title: 'CHEAP WATCHES CLICK HERE', cat: 'other', area: 'A', r: 4, age: 1, at: near(A, -0.008, 0.008), path: upto('REPORTED'), hidden: true, landmark: 'n/a' },
];

const COMMENTS = [
  { c: 'hot1', r: 1, body: 'I nearly lost my scooter wheel in this yesterday.', days: 12 },
  { c: 'hot1', w: 0, body: 'Noted. Crew will inspect it this week.', days: 11, parent: 0 },
  { c: 'hot1', r: 4, body: 'This is the third time it has opened up here.', days: 3 },
  { c: 'hot1', r: 4, body: '[Sample] A rude comment that a moderator hid.', days: 2, hidden: true },
  { c: 'progress', r: 1, body: 'Thanks for the quick response!', days: 4 },
  { c: 'verify', r: 3, body: 'Checked the pole this evening. The light is back on.', days: 1 },
  { c: 'verify', r: 4, body: 'I will check it after dark tomorrow.', days: 0.5, parent: 5 },
];

const REPORTS = [
  { on: 'comment:3', r: 2, reason: 'Rude language aimed at another resident', status: 'OPEN' },
  { on: 'complaint:escalated', r: 4, reason: 'The photo does not look like this street', status: 'OPEN' },
  { on: 'complaint:spam', r: 0, reason: 'Spam advertisement, not a real problem', status: 'ACTIONED' },
];

// ---------------------------------------------------------------- build
async function build() {
  await ensureDefaultCategories();
  const hash = await hashPassword(PASSWORD);
  const mk = (name, role, extra = {}) => ({ name, email: `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@${DOMAIN}`, role, passwordHash: hash, isDemo: true, emailVerifiedAt: new Date(), ...extra });

  const residents = await m.User.create([
    mk('Demo Asha Patel', 'resident'), mk('Demo Bhavik Shah', 'resident'), mk('Demo Chirag Mehta', 'resident'),
    mk('Demo Diya Joshi', 'resident'), mk('Demo Esha Desai', 'resident'),
    mk('Demo Newcomer', 'resident', { emailVerifiedAt: undefined }), // shows the "verify your email" banner
  ]);
  const workers = await m.User.create([mk('Demo Worker Kiran', 'field_worker'), mk('Demo Worker Lata', 'field_worker'), mk('Demo Worker Mohan', 'field_worker')]);
  const managers = await m.User.create([mk('Demo Manager Nita', 'community_manager'), mk('Demo Manager Om', 'community_manager')]);
  const admin = WITH_ADMIN ? await m.User.create(mk('Demo Admin', 'admin')) : null;

  const areas = {
    A: await m.Area.create({ name: '[Sample] Station Area', city: 'Godhra', managers: [managers[0]._id], isDemo: true }),
    B: await m.Area.create({ name: '[Sample] Temple Road Area', city: 'Godhra', managers: [managers[1]._id], isDemo: true }),
  };
  const managerOf = { A: managers[0], B: managers[1] };
  await m.Department.create([
    { name: '[Sample] Sanitation', description: 'Waste, drainage and sanitation', isDemo: true, teams: [{ name: 'Night crew', members: [workers[0]._id, workers[1]._id] }] },
    { name: '[Sample] Roads and Lighting', description: 'Roads, potholes and streetlights', isDemo: true, teams: [{ name: 'Repair team', members: [workers[2]._id] }] },
  ]);

  const cats = Object.fromEntries((await m.Category.find()).map((c) => [c.slug, c]));
  const made = {};
  const stats = { history: 0, assignments: 0, verifications: 0 };

  for (const s of COMPLAINTS) {
    const cat = cats[s.cat];
    const created = ago(s.age);
    const times = s.path.map((_, i) => new Date(created.getTime() + (i / s.path.length) * (Date.now() - created.getTime()) * 0.85));
    const status = s.path.at(-1);
    const reporter = residents[s.r];
    const resolvedStep = s.path.indexOf('RESOLVED');
    const complaint = await m.Complaint.create({
      reporter: reporter._id, title: s.title, isDemo: true, isHidden: Boolean(s.hidden),
      description: `${s.title}. This is sample data created by the seed script, not a real report.`,
      category: cat._id, subcategory: cat.subcategories[0], area: areas[s.area]._id,
      address: `Sample Street, ${areas[s.area].name.replace('[Sample] ', '')}, Godhra`, landmark: s.landmark,
      location: { type: 'Point', coordinates: s.at }, occurredAt: created, createdAt: created,
      images: await photos(cat.name, '#475569'), status,
      supporters: (s.sup ?? []).map((i) => residents[i]._id),
      followers: [reporter._id, ...(s.sup ?? []).map((i) => residents[i]._id)],
      supportingInfo: s.hidden ? '' : 'Sample private note visible only to the reporter and staff.',
      dueAt: new Date(created.getTime() + cat.slaHours * 36e5),
      resolvedAt: resolvedStep >= 0 ? times[resolvedStep] : null,
      duplicateOf: s.dupOf ? made[s.dupOf]._id : undefined,
      priority: { level: 'MEDIUM', score: 0, reasons: ['Calculated below'] },
    });
    made[s.key] = complaint;

    // Status history: who, when and why for every step.
    for (const [i, to] of s.path.entries()) {
      const from = s.path[i - 1] ?? null;
      const declined = from === 'ASSIGNED' && to === 'APPROVED';
      const worker = workers[s.assign?.[0]?.w ?? 0];
      let actor = managerOf[s.area]._id;
      let explanation = '';
      if (to === 'REPORTED') actor = reporter._id;
      else if (declined) { actor = workers[s.assign[0].w]._id; explanation = `Assignment declined: ${s.assign[0].reason}`; }
      else if (['IN_PROGRESS', 'RESOLUTION_SUBMITTED'].includes(to)) actor = worker._id;
      else if (['RESOLVED'].includes(to)) { actor = reporter._id; explanation = 'Confirmed by the reporter'; }
      else if (to === 'REOPENED') { actor = reporter._id; explanation = s.votes[0].comment; }
      else if (to === 'ESCALATED') { actor = null; explanation = 'Automatically escalated: more than 24 hours past the target resolution time'; }
      else if (to === 'REJECTED') explanation = s.reason;
      else if (to === 'DUPLICATE') explanation = 'Same problem as the earlier report nearby';
      else if (to === 'CLOSED') explanation = 'Closed after the resolution was confirmed';
      await m.ComplaintHistory.create({ complaint: complaint._id, fromStatus: from, toStatus: to, actor, explanation, createdAt: times[i] });
      stats.history++;
    }

    // Assignments with notes and before/after evidence.
    const assignedAt = times[s.path.indexOf('ASSIGNED')] ?? created;
    const doneAt = times[s.path.indexOf('RESOLUTION_SUBMITTED')];
    let lastAssignment = null;
    for (const a of s.assign ?? []) {
      lastAssignment = await m.Assignment.create({
        complaint: complaint._id, worker: workers[a.w]._id, assignedBy: managerOf[s.area]._id, status: a.status,
        rejectionReason: a.reason, createdAt: assignedAt,
        notes: (a.notes ?? []).map((body, i) => ({ body, at: new Date(assignedAt.getTime() + (i + 1) * 36e5) })),
        beforeImages: a.before ? await photos('Before work', '#92400e', 2) : [],
        afterImages: a.after ? await photos('After work', '#166534', 2) : [],
        resolutionDescription: a.done, completedAt: a.status === 'COMPLETED' ? doneAt : undefined,
      });
      stats.assignments++;
    }

    // Residents confirming or disputing the resolution.
    for (const v of s.votes ?? []) {
      await m.Verification.create({ complaint: complaint._id, assignment: lastAssignment._id, user: residents[v.r]._id, decision: v.decision, comment: v.comment, createdAt: times.at(-1) });
      stats.verifications++;
    }

    // The reporter's notification about the latest status.
    const done = ['RESOLVED', 'CLOSED', 'REJECTED', 'DUPLICATE'].includes(status);
    await m.Notification.create({
      recipient: reporter._id, complaint: complaint._id, type: status, isDemo: true, readAt: done ? new Date() : null,
      message: `[Sample] “${s.title}” is now ${status.toLowerCase().replaceAll('_', ' ')}.`,
    });
    if (status === 'ASSIGNED' || status === 'IN_PROGRESS') {
      await m.Notification.create({ recipient: workers[s.assign[0].w]._id, complaint: complaint._id, type: 'ASSIGNED', isDemo: true, message: `[Sample] You were assigned “${s.title}”.` });
    }
  }

  // Discussion threads, including one hidden comment.
  const comments = [];
  for (const c of COMMENTS) {
    const author = c.w !== undefined ? workers[c.w] : residents[c.r];
    comments.push(await m.Comment.create({
      complaint: made[c.c]._id, author: author._id, body: c.body, isHidden: Boolean(c.hidden),
      parent: c.parent !== undefined ? comments[c.parent]._id : null, createdAt: ago(c.days),
    }));
  }

  // Flags: two waiting for moderation, one already actioned.
  for (const r of REPORTS) {
    const [type, id] = r.on.split(':');
    const target = type === 'comment' ? comments[Number(id)] : made[id];
    await m.Report.create({
      reporter: residents[r.r]._id, targetType: type === 'comment' ? 'Comment' : 'Complaint', target: target._id,
      reason: r.reason, status: r.status, reviewedBy: r.status === 'ACTIONED' ? managers[0]._id : undefined,
    });
  }

  if (admin) {
    await m.AuditLog.create([
      { actor: admin._id, action: 'sample.role_changed', targetType: 'User', targetId: workers[0]._id, changes: { from: 'resident', to: 'field_worker' } },
      { actor: admin._id, action: 'sample.role_changed', targetType: 'User', targetId: managers[0]._id, changes: { from: 'resident', to: 'community_manager' } },
    ]);
  }

  // Priority scores and the reasons shown on each complaint.
  for (const c of Object.values(made)) await recomputePriority(c._id);

  return { residents, workers, managers, admin, stats, total: COMPLAINTS.length };
}

// ---------------------------------------------------------------- run
try {
  await connectDb(env.MONGODB_URI, { retries: 1 });
  await clear();
  if (CLEAR_ONLY) {
    console.log('Sample data removed.');
  } else {
    const r = await build();
    const rows = [...r.residents.slice(0, 5), ...r.workers.slice(0, 1), ...r.managers, ...(r.admin ? [r.admin] : [])];
    console.log(`\nSample data created: ${r.total} complaints, ${r.stats.history} history entries, ${r.stats.assignments} assignments, ${r.stats.verifications} verifications.`);
    console.log(`\nLog in with any of these (password for all: ${PASSWORD})`);
    for (const u of rows) console.log(`  ${u.role.padEnd(18)} ${u.email}`);
    if (!r.admin) console.log('\nTo also create a demo administrator, run: npm run seed -- --with-admin');
    console.log('Remove everything later with: npm run seed -- --clear\n');
  }
} catch (err) {
  console.error(`Seed failed: ${err.message}`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
