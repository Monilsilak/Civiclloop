# API (v1, Phase 1)

Base path: `/api/v1`

Success: `{ "success": true, "data": ..., "meta": ... }`
Error: `{ "success": false, "error": { "code": "...", "message": "...", "details": [] } }`

Endpoints marked **C** need the header `X-CivicLoop-Client: web`.
Endpoints marked **A** need `Authorization: Bearer <accessToken>`.

| Method | Path | Access | Body / query |
|---|---|---|---|
| POST | `/auth/register` | C | `name`, `email`, `password` |
| POST | `/auth/login` | C | `email`, `password` |
| POST | `/auth/refresh` | C + refresh cookie | none |
| POST | `/auth/logout` | C + refresh cookie | none |
| POST | `/auth/verify-email` | public | `token` |
| POST | `/auth/resend-verification` | A | none |
| POST | `/auth/forgot-password` | public | `email` |
| POST | `/auth/reset-password` | public | `token`, `password` |
| GET | `/users/me` | A | none |
| PATCH | `/users/me` | A | `name?`, `phone?`, `notificationPrefs?` |
| POST | `/users/me/password` | A | `currentPassword`, `newPassword` |
| POST | `/users/me/deactivate` | A | `password` |
| GET | `/admin/users` | A, admin | `?page&limit&search&role` |
| PATCH | `/admin/users/:id/role` | A, admin | `role` |
| PATCH | `/admin/users/:id/status` | A, admin | `isActive` |
| GET | `/admin/audit-logs` | A, admin | `?page&limit` |

`GET /health` (outside `/api`) returns 200 when the database is connected, otherwise 503.

Common error codes: `VALIDATION_ERROR` 400, `UNAUTHENTICATED` 401, `INVALID_CREDENTIALS` 401,
`INVALID_SESSION` 401, `FORBIDDEN` 403, `CSRF_REJECTED` 403, `CONFLICT` 409, `ACCOUNT_LOCKED` 423,
`RATE_LIMITED` 429, `DATABASE_UNAVAILABLE` 503.

## Endpoints added in Phases 2 to 5

All need authentication unless marked public.

| Method | Path | Access | Body / query |
|---|---|---|---|
| GET | `/complaints/lookups` | any user | categories and areas |
| GET | `/complaints` | any user | `?page&limit&status&category&area&from&to&search&mine` |
| POST | `/complaints` | any user | multipart: fields + 1-5 `images`, UUID `idempotencyKey` |
| POST | `/complaints/duplicates` | any user | `category`, `lng`, `lat`, `title`, `description` |
| GET, PATCH | `/complaints/:id` | any user; edit: owner while REPORTED | |
| PUT, DELETE | `/complaints/:id/support`, `/complaints/:id/follow` | any user | |
| GET | `/complaints/:id/timeline` | any user | |
| POST | `/complaints/:id/status` | manager, admin | `to`, `explanation`, `duplicateOf?` |
| POST | `/complaints/:id/assign` | manager, admin | `workerId`, `departmentId?` |
| POST | `/complaints/:id/verify` | reporter, supporters | `decision`, `comment` |
| POST | `/complaints/:id/reopen` | reporter | `reason` |
| GET, POST | `/complaints/:id/comments` | any user | `body`, `parent?` |
| GET | `/manage/queue` | manager, admin | list filters + `overdue` |
| GET | `/manage/assignment-options` | manager, admin | |
| GET | `/assignments` | field worker | `?page&history` |
| POST | `/assignments/:id/respond` | assigned worker | `accept`, `reason` |
| POST | `/assignments/:id/start` | assigned worker | |
| POST | `/assignments/:id/notes` | assigned worker | `body` |
| POST | `/assignments/:id/before-photos` | assigned worker | multipart `images` |
| POST | `/assignments/:id/complete` | assigned worker | multipart `resolutionDescription`, `images` |
| POST | `/reports` | any user | `targetType`, `target`, `reason` |
| GET | `/moderation/reports` | manager, admin | |
| POST | `/moderation/reports/:id` | manager, admin | `action`: `hide` or `dismiss` |
| GET | `/notifications` | any user | `?page&limit` |
| POST | `/notifications/read` | any user | |
| GET | `/map/complaints` | any user | list filters |
| GET | `/public/stats` | public | aggregate numbers only |
| GET | `/analytics` | manager, admin | `?from&to&includeDemo` |
| GET | `/analytics/export` | manager, admin | CSV, `?from&to&includeDemo` |
| GET, POST, PATCH | `/admin/categories`, `/admin/areas`, `/admin/departments` (PATCH with `/:id`) | admin | |
| GET, PATCH | `/admin/settings` | admin | |
