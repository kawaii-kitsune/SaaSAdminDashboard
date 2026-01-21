# Deployment Guide

## Frontend (Vercel)
1) Import `frontend` as a project.
2) Build command: `npm run build`
3) Output directory: `dist`
4) Env var: `VITE_API_URL=https://<your-backend-host>/v1`
5) Deploy.

## Backend (Render/Railway/Fly)
1) Use `backend` directory.
2) Install: `npm install`
3) Start: `npm run start`
4) Run migrations: `npx prisma migrate deploy`
5) Required env vars:
   - `DATABASE_URL`
   - `JWT_ACCESS_SECRET`
   - `JWT_REFRESH_SECRET`
   - `ACCESS_TOKEN_TTL`
   - `REFRESH_TOKEN_TTL`
   - `FRONTEND_ORIGIN`
   - `REDIS_URL`
   - `SMTP_*` (optional for email worker)

## Worker (BullMQ)
Deploy `backend` again with command:
```
npm run worker
```

## Notes
- Disable legacy routes in production: `ENABLE_LEGACY_ROUTES=false`
- Ensure CORS `FRONTEND_ORIGIN` matches your Vercel URL.
