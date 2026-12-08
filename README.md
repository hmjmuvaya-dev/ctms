# CTMS Enterprise — Corporate Treasury, Cash Flow & Financial Intelligence Platform

Platform manajemen kas korporasi, treasury, analisis arus kas hybrid (Direct & Indirect), perencanaan anggaran/skenario, dan tata kelola multi-tenant dengan presisi desimal (`Decimal.js`) serta kontrol akses RBAC 15 peran.

## Status Fase
- **Phase 1 (Foundation & Core Enterprise)**: Selesai pada runtime Vite 8.3 + React 19 + Express 4.21 + `node:sqlite`, dengan skema PostgreSQL/Supabase lengkap (`supabase/migrations/0001`–`0018`) dan modular financial engine (`src/lib/financial-engine/`).

## Arsitektur Singkat
- **Frontend**: React 19 + TypeScript + Tailwind CSS v4 (`src/App.tsx`, `src/features/*`, `src/components/*`).
- **Backend Server**: Express (`server.ts`, `src/server/appFactory.ts`, `src/server/routes/coreRoutes.ts`, `src/server/routes/phase1Routes.ts`).
- **Database Runtime**: `node:sqlite` (`data/ctms.db`) dengan 3 migrasi berurutan (`src/server/db/migrations/0001..0003`) dan `PRAGMA foreign_keys = ON`.
- **Database Cloud / Supabase Migrations**: 18 file migrasi PostgreSQL berurutan (`supabase/migrations/0001`–`0018`) lengkap dengan helper RLS `SECURITY DEFINER`, trigger append-only `audit_logs`, dan seed referensi.
- **Financial Engine**: `Decimal.js` di seluruh kalkulasi keuangan (`src/lib/financial-engine/cash-position.ts`, `cash-flow.ts`, `currency-conversion.ts`, `rounding.ts`, `formula-registry.ts`, `calculations.ts`).

## Menjalankan Secara Lokal
```bash
npm install
cp .env.example .env
npm run dev
```
Aplikasi dan API berjalan pada `http://localhost:3000`.

## Pengujian & Verifikasi
```bash
npm test          # Vitest (unit, schema, API security integration, E2E workflow)
npm run typecheck # TypeScript strict typecheck (tsc --noEmit)
npm run build     # Vite production build + PWA manifest/SW
```

## Dokumentasi Phase 1
- `docs/architecture/phase-1-architecture.md`
- `docs/database/phase-1-schema.md`
- `docs/database/migration-guide.md`
- `docs/security/rbac-matrix.md`
- `docs/security/rls-policies.md`
- `docs/security/security-checklist.md`
- `docs/formulas/cash-position.md`
- `docs/formulas/cash-flow.md`
- `docs/testing/phase-1-test-report.md`
- `docs/deployment/local-setup.md`
- `docs/deployment/vercel-supabase-setup.md`
- `docs/phase-1-handover.md`
