# Arsitektur Phase 1 — CTMS Enterprise

## 1. Gambaran Umum Runtime
CTMS Enterprise berjalan sebagai aplikasi full-stack terintegrasi pada Node.js (`server.ts`) dengan:
- **HTTP & API Layer**: Express 4.21 di port `3000` (`src/server/appFactory.ts`), melayani API `/api/*` dan middleware Vite di mode development (atau static bundle `dist/` di mode production).
- **UI Layer**: React 19 + TypeScript + Tailwind CSS v4 + Recharts + Lucide icons (`src/App.tsx`). Token sesi disimpan **hanya di memori React state** (tidak pernah di `localStorage` atau `sessionStorage`).
- **Database Layer (Runtime)**: `node:sqlite` (`data/ctms.db`) dengan mode WAL dan foreign keys aktif, dimigrasi otomatis oleh `initDatabase()` di `src/server/db/database.ts`.
- **Cloud PostgreSQL / Supabase Parity**: Klien SDK `@supabase/supabase-js` tersedia di `src/lib/supabase/client.ts` (anon key) dan `src/lib/supabase/server.ts` (service role, server-only), didukung oleh 18 migrasi PostgreSQL di `supabase/migrations/0001..0018`.

## 2. Alur Keamanan & Multi-Tenancy
1. Setiap permintaan API terproteksi melewati `requireAuth(db)` yang memvalidasi session token SHA-256 pada tabel `user_sessions` (memastikan user aktif dan sesi belum kedaluwarsa/dicabut).
2. `resolveScopeCompanyIds()` dan `checkTenantCompanyPermission()` memeriksa tenant, grup/perusahaan, serta izin `(module, action)` berdasarkan `RBAC_MATRIX` (15 role).
3. Setiap aksi mutasi sensitif dicatat ke `audit_logs` melalui `recordAuditLog()`, yang otomatis menyensor field sensitif (`password`, `token`, `secret`, `accountNumberEncrypted`, dll.) menjadi `"[REDACTED]"`.
4. Nomor rekening bank dienkripsi AES-256-GCM sebelum disimpan dan selalu dikembalikan dalam bentuk masked (`******7890`) untuk peran non-pemilik otoritas penuh.

## 3. Batasan Phase 1 vs Phase 2
- **Phase 1**: Fondasi org/cabang/departemen/cost-center, RBAC 15 role, Master Data 8 mata uang/bank/counterparty/kategori arus kas, enkripsi rekening bank, siklus transaksi kas (`DRAFT -> SUBMITTED/PENDING_APPROVAL -> APPROVED/REJECTED/CANCELLED` + `REVERSAL`), Cash Position Snapshot, Direct Cash Flow Daily/Weekly/Monthly + drill-down, serta modul lanjutan yang sudah berjalan (`treasury`, `planning`, `working-capital`, `industries`, `macro-ai`).
- **Phase 2**: Ekspansi cloud Supabase live auth/RLS cutover (jika target deployment bermigrasi penuh ke Postgres), multi-stage approval workflow engine menggunakan tabel `approval_requests`/`approval_actions`, dan otomasi rekonsiliasi bank MT940/CAMT.053.
