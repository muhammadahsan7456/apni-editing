# Deployment Architecture — Apni Editing

## 1. Split Architecture
- **Frontend (`src/`):** Deployed as a static SPA on **Vercel** (`vercel.json`). Basic local-first editing works even if the backend is offline.
- **Backend (`backend/`):** Independently deployable **NestJS** service (Docker via `backend/Dockerfile`, or Railway/Render/Fly.io/VPS).
- **Database:** Managed **PostgreSQL 16+** (`DATABASE_URL`).
- **Optional Future Infrastructure:**
  - **Redis + BullMQ:** Only needed when server-side FFmpeg render workers are enabled (`docker compose --profile jobs up -d`).
  - **Object Storage (S3 / Cloudflare R2):** Configured via `STORAGE_PROVIDER=s3` + `S3_*` env vars when cloud media uploads are enabled.

## 2. Local Development
```powershell
# 1. Start PostgreSQL (via Docker Compose or local PostgreSQL 16)
docker compose up -d postgres

# 2. Backend setup & migrations
cd backend
cp .env.example .env
npm ci
npx prisma migrate dev
npm run prisma:seed
npm run start:dev   # http://localhost:3001/api/v1 (Swagger: /api/docs)

# 3. Frontend setup (in repo root)
cd ..
npm ci
npm run dev         # http://localhost:5173 (proxies /api -> localhost:3001)
```

## 3. Production Commands & Health Check
- Migrate production DB: `npx prisma migrate deploy`
- Build & run backend: `npm run build && npm run start:prod`
- Health check endpoint: `GET /api/v1/health` (returns `{ ok: true, database: "connected" }`)
- **Backup & Restore:**
  - Backup: `pg_dump "$DATABASE_URL" -Fc -f apni_editing_backup.dump`
  - Restore: `pg_restore -d "$DATABASE_URL" --clean --if-exists apni_editing_backup.dump`
