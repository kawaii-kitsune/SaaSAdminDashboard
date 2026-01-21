# SaaS Admin Dashboard

## Problem
Fast-growing SaaS teams need a secure admin console that handles authentication, auditability, and multi-tenant operations without compromising on UX.

## Solution
A production-ready admin dashboard with JWT auth + refresh tokens, org-level RBAC, audit logging (real-time), analytics, CSV exports, and feature flags, built for deployment and observability.

## Stack
- **Frontend:** React + Vite + Socket.IO client
- **Backend:** Express + Prisma + Postgres + Redis + BullMQ
- **Auth:** JWT access/refresh + CSRF protection for refresh
- **Infra:** Docker Compose, Prometheus metrics, Swagger UI

## Live demo
- **Web:** https://<your-vercel-app>.vercel.app
- **API:** https://<your-backend-host>/v1

> Replace these links after deploying (see Deployment below).

## Screenshots / GIF
![Users](docs/screenshots/users.png)
![Organizations](docs/screenshots/organizations.png)
![Insights](docs/screenshots/insights.png)
![Audit Logs](docs/screenshots/audit.png)
![Feature Flags](docs/screenshots/flags.png)
![Overview GIF](docs/gifs/overview.gif)

Generate assets from the running app:
```bash
cd "SaaS Admin Dashboard/e2e"
npm install
npm run capture
```

## Architecture
See `docs/architecture.mmd` or preview in GitHub with Mermaid support:

```mermaid
flowchart LR
  subgraph Client
    UI[React Admin UI]
  end

  subgraph API
    API[Express API /v1]
    Auth[JWT + Refresh]
    Flags[Feature Flags]
    Audit[Audit Service]
    Realtime[Socket.IO]
  end

  subgraph Data
    PG[(Postgres)]
    Redis[(Redis)]
  end

  subgraph Worker
    Jobs[BullMQ Worker]
    Mail[Email Provider]
  end

  UI -->|REST| API
  UI -->|Socket.IO| Realtime
  API --> Auth
  API --> Audit
  API --> Flags
  API --> PG
  API --> Redis
  Jobs --> Redis
  Jobs --> Mail
  API --> Jobs
```

## Local setup
```bash
cd "SaaS Admin Dashboard/backend"
cp .env.example .env
npm install
npx prisma migrate dev --name init
npx prisma db seed
npm run dev
```

Optional worker (emails):
```bash
cd "SaaS Admin Dashboard/backend"
npm run worker
```

```bash
cd "SaaS Admin Dashboard/frontend"
cp .env.example .env
npm install
npm run dev
```

## Docker
```bash
cd "SaaS Admin Dashboard"
docker compose up --build
```
Update JWT secrets in `docker-compose.yml` before deploying anywhere public.

## Deployment (Vercel + backend host)
1) **Frontend (Vercel)**
   - Set `VITE_API_URL` to your backend URL (e.g. `https://your-api/v1`).
   - Build command: `npm run build` (from `frontend`).
   - Output directory: `dist`.

2) **Backend (Railway/Render/Fly)**
   - Set env vars from `backend/.env.example`.
  - Run migrations: `npx prisma migrate deploy`.
  
See `docs/DEPLOY.md` for full deployment steps.

## First login
- Use the **First time setup** option on the login screen to create the initial admin account.
- Passwords must be at least 8 characters.

## Tests
```bash
cd "SaaS Admin Dashboard/backend"
npm run test
```

```bash
cd "SaaS Admin Dashboard/frontend"
npm run test
```

## E2E tests
```bash
cd "SaaS Admin Dashboard/e2e"
npm install
npx playwright install
npm run test
```
E2E assumes an admin exists (default seed: `admin@company.com` / `ChangeMe123!`) and the API/UI are running.

## Lint & format
```bash
cd "SaaS Admin Dashboard/backend"
npm run lint
```

```bash
cd "SaaS Admin Dashboard/frontend"
npm run lint
npm run format
```

## Operational notes
- API versioning lives under `/v1` (legacy routes can be disabled via `ENABLE_LEGACY_ROUTES=false`).
- Swagger UI: `http://localhost:4000/docs`
- Prometheus metrics: `http://localhost:4000/metrics`
- Feature flags control insights, CSV exports, and real-time audit streaming.
