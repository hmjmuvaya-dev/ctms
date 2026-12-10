# CTMS Enterprise — Corporate Treasury, Cash Flow & Financial Intelligence Platform

Platform manajemen kas korporasi, treasury, analisis arus kas hybrid (Direct & Indirect), perencanaan anggaran/skenario, Financial Control Tower, Governed AI Treasury Copilot, serta **Financial Intelligence 2.0 Suite** (*Formula Laboratory*, *Cash Pooling Optimizer*, *Financial Digital Twin*, *Executive Decision Workspace*, *Automated Schema Parity Checker*, dan *Integration Operations Center*) dengan presisi desimal (`Decimal.js`), format Rupiah **EYD V** (`Rp1.500.000`, `-Rp1.250.000`, `Rp0`), dan kontrol akses RBAC 15 peran.

## Metrik Repositori Terverifikasi (Sumber Otoritatif: `GET /api/intelligence/system-metadata`)
- **Kode Sumber**: 155 file TypeScript/TSX (~125.702 baris kode), 20 direktori fitur UI, 20 layanan backend.
- **API Backend**: **12 file rute** / **316 endpoint** Express 4.21 dengan validasi Zod, proteksi autentikasi sesi opaque, isolasi multi-tenant, serta verifikasi kepemilikan entitas perusahaan (`resolveScopeCompanyIds`).
- **Database Runtime Lokal**: `node:sqlite` (mode WAL, `PRAGMA foreign_keys = ON`, default `data/ctms.db` atau `CTMS_DB_PATH`) dengan **20 migrasi berurutan** (`src/server/db/migrations/0001`–`0020`), **217 tabel unik**, 103 indeks, dan 8 trigger *append-only*.
- **Database Cloud / Supabase PostgreSQL**: **43 migrasi berurutan** (`supabase/migrations/0001`–`0043`), **207 tabel unik**, **100% Row Level Security (207/207 tabel)**, 167 pernyataan `CREATE POLICY` eksplisit (+ kebijakan `FOREACH` terotomasi), dan 6 trigger.
- **Paritas Skema SQLite ↔ PostgreSQL**: **203 tabel bersama** (**100% core parity**, 0 *unexplained gap*, 14 tabel khusus SQLite dan 4 tabel khusus PostgreSQL yang seluruhnya terklasifikasi sebagai *intentional platform diff* atau *legacy compatibility*).
- **Financial Engine**: **31 formula terverifikasi** (`FORMULA_REGISTRY`) berbasis `Decimal.js` (`ROUND_HALF_UP`, zero `eval()`), termasuk 21 formula interaktif di *Formula Laboratory*.
- **Katalog Modul & Analitik**:
  - `MASTER_AUDIT_CATALOG`: **8 Phase · 66 Modul · 998 Submodul**
  - `MASTER_PROMPT_52_CATALOG`: **52 Modul · 193 Grup · 1.353 Submodul · 18 Dashboard Visual · 40 Grafik ECharts · 15 Filter Global**
- **Pengujian Otomatis**: **22 suite Vitest · 150 kasus uji lulus** (termasuk *Golden Test Cases* presisi desimal, isolasi lintas tenant, *Segregation of Duties*, dan benchmark 1.000 transaksi multi-mata uang).

## Arsitektur Singkat
- **Frontend**: React 19 + TypeScript + Vite 8.3 + Tailwind CSS v4 + Apache ECharts 6 + VitePWA (`src/App.tsx`, `src/features/*`, `src/components/*`).
- **Backend Server**: Express (`server.ts`, `src/server/appFactory.ts`, `src/server/routes/*.ts`, `src/server/services/*.ts`) berjalan pada port `3000`.
- **Variabel Lingkungan Kunci** (lihat `.env.example`):
  - `CTMS_DB_PATH`, `SESSION_SECRET`, `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`
  - Rate limiter terdistribusi opsional: `RATE_LIMIT_REDIS_URL` & `RATE_LIMIT_REDIS_TOKEN` (fallback aman ke *in-memory token bucket* bila tidak diset).
  - Notifikasi email opsional: `SMTP_HOST` (fallback ke notifikasi dalam aplikasi).

## Menjalankan Secara Lokal
```bash
npm install
cp .env.example .env
npm run dev
```
Aplikasi dan API berjalan pada `http://localhost:3000` (HMR WebSocket dinonaktifkan untuk stabilitas iframe).

## Pengujian & Verifikasi
```bash
npm test          # Vitest (22 suite / 150 uji unit, skema, golden test, keamanan API & E2E)
npm run lint      # TypeScript strict typecheck (tsc --noEmit)
npm run build     # Vite production build + PWA manifest/SW
```

## Dokumentasi Utama
- Konteks Produk & Desain: `PRODUCT.md`, `DESIGN.md`, `AGENTS.md`, `design-system/ctms-enterprise/MASTER.md`
- Master Plan & 16 Laporan Audit/Deliberabel 2026: `docs/masterplan/` (`CTMS_INDEPENDENT_TECHNICAL_AUDIT.md`, `CTMS_DATABASE_PARITY_REPORT.md`, `CTMS_FINANCIAL_FORMULA_VALIDATION.md`, `CTMS_SECURITY_REVIEW.md`, `CTMS_TARGET_ARCHITECTURE.md`, `CTMS_TEST_AND_VALIDATION_REPORT.md`, `CTMS_FINAL_COMPLETION_REPORT.md`, dll.)
