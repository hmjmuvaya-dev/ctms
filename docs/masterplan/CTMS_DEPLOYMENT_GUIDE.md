# CTMS Enterprise — Deployment Guide

- **Last Verified Against Repository:** 2026-12-08
- **Server Port:** `3000` (required for embedded preview / Cloud Run container)

## 1. Environment Variables (No Secrets Committed)
Refer to `.env.example` for templates. Common configuration variables:
| Variable | Required | Purpose |
| --- | --- | --- |
| `PORT` | Optional (default `3000`) | HTTP listen port |
| `CTMS_DB_PATH` | Optional | Local SQLite database file path (preserve existing runtime DB!) |
| `APP_URL` / `CORS_ALLOWED_ORIGINS` | Recommended in prod | Strict CORS allowlist origins |
| `GEMINI_API_KEY` | Optional | Enables optional live Gemini executive commentary in Copilot & AI Analyst |
| `SUPABASE_URL` / `SUPABASE_ANON_KEY` / `SUPABASE_SERVICE_ROLE_KEY` | For PG cloud | Target Supabase PostgreSQL project |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | Optional | Enables distributed rate limiting (`redis-rest`) |
| `SMTP_HOST` / `SMTP_USER` / `SMTP_PASS` | Optional | Enables outbound email alert delivery |

## 2. Local Development & Verification Commands
```bash
npm install
npm run lint        # TypeScript strict type-check (tsc --noEmit)
npx vitest run      # Execute all 21 automated test suites (136 tests)
npm run build       # Build Vite SPA + PWA precache manifest into dist/
npm run dev         # Start Express + Vite middleware server on port 3000
```

## 3. Cloud / Container Deployment
- **Full-stack Node.js (Cloud Run / VM):** Build with `npm run build` and start with `npm start` (`server.ts`). Mount persistent disk if using SQLite, or point to managed Supabase PostgreSQL for multi-instance scaling.
- **Supabase PostgreSQL Migration Apply:** Apply `supabase/migrations/0001_*.sql` through `0042_*.sql` in strict lexicographical order. Verify `ENABLE ROW LEVEL SECURITY` is active on every table.
- **Post-Deploy Verification:** Query `GET /api/ready` and confirm HTTP `200`, `status: "ok"`, `migrationsApplied: 19`, and `supabaseMigrationsCount: 42`.
