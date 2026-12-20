# CivicLoop architecture

## System

```
Browser (React + Vite + Tailwind)
   |  HTTPS, REST /api/v1
   |  access JWT in Authorization header
   |  refresh token in httpOnly cookie
   v
Express API
   routes -> middleware (rate limit, CSRF, auth, RBAC, validation)
          -> controllers (HTTP only)
          -> services (business logic)
          -> Mongoose models
   |                |                 |
   v                v                 v
MongoDB Atlas   SMTP (optional)   Image storage (Phase 2)
```

## Folder structure

```
civicloop/
├── backend/
│   ├── src/
│   │   ├── config/        env validation, db, logger
│   │   ├── controllers/   request/response handling
│   │   ├── middleware/    auth, validation, security, errors
│   │   ├── models/        Mongoose schemas
│   │   ├── routes/        versioned REST routes
│   │   ├── services/      business logic
│   │   ├── validators/    Zod request schemas
│   │   ├── utils/
│   │   ├── jobs/          (added in Phase 4: escalation)
│   │   ├── app.js
│   │   └── server.js
│   ├── scripts/create-admin.js
│   ├── tests/
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── api/           Axios client + token refresh
│   │   ├── components/    reusable UI + route guards
│   │   ├── context/       Auth and UI (theme, toasts)
│   │   ├── layouts/
│   │   ├── pages/
│   │   └── test/
│   └── Dockerfile
├── docs/
├── docker-compose.yml
└── README.md
```

## Database schema

| Collection | Purpose | References | Notable indexes |
|---|---|---|---|
| User | Accounts and roles | Area, Department | unique `email`, `role` |
| Complaint | A reported problem | User, Category, Area, Complaint (duplicateOf) | `2dsphere` location, status+category+date, unique reporter+idempotencyKey |
| Category | Problem types, SLA, safety weight | none | unique `name`, `slug` |
| Comment | Threaded discussion | Complaint, User, Comment (parent) | complaint+date |
| Assignment | One worker's attempt at a complaint | Complaint, User, Department | worker+status+date |
| Notification | In-app notices | User, Complaint | recipient+read+date |
| ComplaintHistory | Append-only status changes | Complaint, User | complaint+date |
| Verification | Confirm or dispute a resolution | Complaint, Assignment, User | unique assignment+user |
| Department | Departments and their teams | User | unique `name` |
| Area | Neighbourhood boundaries | User (managers) | `2dsphere` boundary, unique name+city |
| AuditLog | Sensitive actions | User | date |
| Report | Flags on complaints or comments | User, Complaint/Comment | unique reporter+target |
| Session *(extra)* | Hashed refresh tokens | User | unique `tokenHash`, TTL on `expiresAt` |

All schemas are defined in Phase 1. Later phases may add fields as features are built.

## Authentication

1. Login or registration returns a 15-minute access JWT and sets a random refresh token in an
   `httpOnly` cookie scoped to `/api/v1/auth`. Only the SHA-256 of the refresh token is stored.
2. The frontend keeps the access token in memory only (not localStorage).
3. `POST /auth/refresh` atomically marks the old refresh token used and issues a new one in the
   same *family*. Presenting a used token again deletes the whole family.
4. Logout deletes the family. Password change, password reset, role change and deactivation
   delete all of the user's sessions and bump `tokenVersion`.
5. Five wrong passwords lock the account for 15 minutes. Credential routes are also rate limited.
6. Cookie endpoints require a custom header (forces a CORS preflight) and check `Origin`.

## Authorization

- Registration always creates a `resident`. Request schemas are strict, so a `role` field is rejected.
- On every request the user, role and active flag are loaded from the database.
- Roles change only through `PATCH /admin/users/:id/role` (admin only, audited) or the
  server-side `create-admin` CLI.
- Frontend route guards are for UX. The API is the security boundary.
- Ownership checks and lifecycle transition rules arrive with complaints in Phases 2 and 3.
