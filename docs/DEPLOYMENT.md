# Deploying CivicLoop

These steps have been written for this codebase but have not been executed against live services. Do the smoke test in section 7 before giving the URL to anyone.

## 1. GitHub

```bash
cd civicloop
git init && git add . && git commit -m "CivicLoop"
git branch -M main
git remote add origin https://github.com/<you>/civicloop.git
git push -u origin main
```
`.env` files are git-ignored. Check `git status` before the first push anyway.

## 2. MongoDB Atlas

1. Create a cluster and a database user with read/write access to one database, e.g. `civicloop`.
2. Under Network Access, allow your backend host's outbound IP addresses.
3. Copy the connection string and add the database name:
   `mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/civicloop?retryWrites=true&w=majority`

Indexes are created by Mongoose on startup. Default categories are inserted if there are none.

## 3. Backend (any Docker host: Render, Railway, Fly.io, a VPS)

- Root directory: `backend`
- Dockerfile target: `production` (it is the last stage, so it is also the default)
- Health check path: `/health`
- Run **one instance** to start with: rate limits are in memory and the hourly job runs in-process.

## 4. Frontend (Vercel)

- Import the repository, set Root Directory to `frontend`, framework preset Vite.
- Set `VITE_API_URL=https://api.yourdomain.com` and deploy. `vercel.json` handles client-side routes.

## 5. Environment variables (backend)

| Variable | Production value |
|---|---|
| `NODE_ENV` | `production` |
| `MONGODB_URI` | Atlas connection string |
| `JWT_ACCESS_SECRET` | Random, 32+ characters |
| `CLIENT_ORIGINS` | `https://app.yourdomain.com` |
| `APP_URL` | `https://app.yourdomain.com` |
| `PUBLIC_API_URL` | `https://api.yourdomain.com` |
| `COOKIE_SECURE` | `true` |
| `COOKIE_SAMESITE` | `lax` for subdomains of one domain; `none` for unrelated domains |
| `TRUST_PROXY` | `1` behind a single proxy (check your host) |
| `STORAGE_DRIVER` | `cloudinary`, plus the three `CLOUDINARY_*` values. Use `local` only with a persistent disk mounted at `/app/uploads` |
| `SMTP_*`, `MAIL_FROM` | Your mail provider. Without SMTP, verification and reset emails are **not sent** in production |

## 6. Domain and HTTPS

Point `app.yourdomain.com` at the frontend host and `api.yourdomain.com` at the backend host, and enable managed TLS on both. Two subdomains of one domain is strongly recommended: on unrelated domains (e.g. `x.vercel.app` + `y.onrender.com`) browsers may block the session cookie as third-party.

Create the first administrator from a shell on the backend host:
```bash
npm run create-admin -- you@yourdomain.com "Your Name"
```

The default map tiles come from OpenStreetMap's public servers, which have a [usage policy](https://operations.osmfoundation.org/policies/tiles/). For real traffic, switch to a tile provider in `frontend/src/components/MapPicker.jsx`.

## 7. Production smoke test

- [ ] `https://api.yourdomain.com/health` returns `"database": "up"`
- [ ] Register, verify the email, log out, log in, refresh the page (session survives)
- [ ] Reset a password from the emailed link
- [ ] Report a problem with a photo; the photo still loads after redeploying the backend
- [ ] As a manager: review, approve, assign
- [ ] As a field worker: accept, start, submit with an after photo
- [ ] As a manager: send to community verification
- [ ] As the reporter: confirm; the complaint becomes Resolved and the timeline is complete
- [ ] As a resident: `/app/admin/users` is not accessible
- [ ] `/public` loads signed out and shows no names or emails
- [ ] Go offline, save a draft, reconnect; exactly one complaint is created
