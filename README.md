# CivicLoop

Neighbourhood problem reporting and resolution platform (MERN). All 6 phases are written.

CivicLoop is not a government service and does not submit complaints to any municipality.

## Verification status

| Part | Status |
|---|---|
| Frontend tests (28) | Run, passing |
| Frontend production build | Run, succeeds |
| 15 pages at 360, 390, 768, 1024, 1440px | Checked in headless Chrome against stubbed API responses: they render, no horizontal scroll |
| Backend code | Syntax-checked only. **Never started** |
| Backend tests | Written, **never run** |
| Frontend and backend working together | **Not tested** |
| Docker images | **Not built** (Compose file for Phase 1 was validated) |
| Atlas, Cloudinary, SMTP, service worker, deployment | **Not tested** |

Expect to fix some backend bugs on first run. Start with `cd backend && npm test`.

## Features

- Auth: rotating refresh tokens, email verification, password reset, lockout, 4 roles
- Reporting with photos, map pin, duplicate detection, offline drafts
- Lifecycle with assignments, before/after evidence, resident verification, full timeline
- Comments, support, follow, share, flags and moderation, notifications
- Explainable priority score and hourly escalation of overdue complaints
- Clustered map, analytics, CSV export, hotspots, health score, public dashboard
- Admin: users, roles, categories, areas, departments and teams, settings, audit log

## Run locally

Requires Node 20+ and MongoDB (Atlas, a local install, or Docker).

```bash
# Terminal 1
cd backend
npm install
cp .env.example .env        # set MONGODB_URI and JWT_ACCESS_SECRET
npm run dev                 # http://localhost:5000/health

# Terminal 2
cd frontend
npm install
cp .env.example .env
npm run dev                 # http://localhost:5173
```

Or: `docker compose up --build`

## First administrator, and sample data

```bash
cd backend
npm run create-admin -- you@example.com "Your Name"   # there is no default admin
npm run seed                                          # optional; prints demo logins
npm run seed -- --clear                               # remove sample data
```

Without SMTP, verification and password-reset links are printed in the backend terminal (development only).

## Tests

```bash
cd backend  && npm test     # first run downloads a temporary MongoDB
cd frontend && npm test
```

`TEST_MONGODB_URI` can point the backend tests at your own **disposable** database. The tests delete data.

## Try the full loop

1. Register a resident and report a problem.
2. As admin, give two other accounts the roles Community manager and Field worker.
3. Manager: Complaint queue → open it → Under review → Approved → Assign.
4. Worker: My assignments → Accept → Start work → Submit as completed with a photo.
5. Manager: open it → Community verification.
6. Resident: open it → "Yes, it's fixed". It becomes Resolved.

## Known limitations

- Gujarati and Hindi cover the navigation only; the structure for translating the rest is in `frontend/src/context/I18nContext.jsx`.
- Areas are chosen from a list; there is no UI for drawing area boundaries.
- Complaints are assigned to a worker and optionally a department; teams are managed but not selected at assignment time.
- Multi-step writes are not wrapped in MongoDB transactions; status changes use conditional updates.
- Rate limits are in memory and the escalation job runs in-process, so run one backend instance.
- Map tiles use OpenStreetMap's public servers, which are not meant for heavy production traffic.

## Phases

1. Foundation: architecture, schemas, auth, roles
2. Reporting: form, uploads, map picker, duplicate detection
3. Resolution: lifecycle, assignments, evidence, verification
4. Community: comments, moderation, notifications, priority, escalation, map
5. Insight: analytics, CSV, hotspots, health score, public dashboard, admin configuration
6. Production: offline drafts, language support, seed data, deployment guide

## Docs

- [Architecture, schema, auth design](docs/ARCHITECTURE.md)
- [API reference](docs/API.md)
- [Deployment guide](docs/DEPLOYMENT.md)
