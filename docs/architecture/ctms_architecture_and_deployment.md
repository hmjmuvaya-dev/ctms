# Arsitektur, Keamanan, Database & Panduan Deployment CTMS Enterprise

## 1. Architecture Overview
CTMS Enterprise menggunakan arsitektur **modular multi-tenant** dengan pemisahan ketat antara:
- **Presentation Layer (`src/features/*`, `src/components/*`)**: React 19 + TypeScript Strict + Tailwind CSS v4 + Recharts + PWA (`vite-plugin-pwa`). Tidak mengandung kalkulasi finansial tersembunyi ataupun kredensial server.
- **Central Financial Calculation Engine (`src/lib/financial-engine/*`)**: Mesin perhitungan berbasis `decimal.js` (presisi 28 digit, *zero floating-point money*). Terdokumentasi pada `FORMULA_REGISTRY`.
- **Server & Security Layer (`server.ts`, `src/server/*`)**: Express API routes tervalidasi Zod, dilengkapi autentikasi `scrypt` + HMAC Bearer session, kontrol akses 15 Role RBAC, isolasi tenant/perusahaan, Period Lock, Maker-Checker, Audit Trail dengan `X-Correlation-Id`, dan Rate Limiter.
- **AI Intelligence Layer (`src/server/services/aiAnalystService.ts`)**: Menggunakan SDK resmi `@google/genai` (`gemini-4-hydrogen`) di server-side dengan konteks data terverifikasi dari database & calculation engine serta proteksi prompt injection.

## 2. Database Domain Map & Migrations
- **Runtime Local/Preview**: SQLite (`node:sqlite` `DatabaseSync`) dengan migrasi berurutan di `src/server/db/migrations/0001_initial_schema.sql`, `PRAGMA foreign_keys = ON`, dan tipe string desimal untuk presisi uang.
- **Target Production Supabase PostgreSQL**: Migrasi SQL tersedia pada `supabase/migrations/`:
  - `0001_core_tenant_organization.sql`: `tenants`, `corporate_groups`, `companies`, `branches`, `departments`, `fiscal_periods`, `exchange_rates`.
  - `0002_financial_core_and_audit.sql`: `profiles`, `memberships`, `bank_accounts`, `cash_transactions`, `treasury_instruments`, `audit_logs` dengan tipe `NUMERIC(20,4)`.
  - `0003_rls_and_indexes.sql`: Fungsi pembantu non-rekursif `SECURITY DEFINER` (`SET search_path = public`) dan kebijakan Row-Level Security (RLS) pada seluruh tabel sensitif.

## 3. Strategi Keamanan Multi-Tenant & RBAC
- **15 Role RBAC (`src/config/rbac.ts`)**: `SUPER_ADMIN`, `GROUP_ADMIN`, `GROUP_CFO`, `COMPANY_CFO`, `FINANCE_DIRECTOR`, `TREASURY_MANAGER`, `FINANCE_MANAGER`, `FINANCIAL_CONTROLLER`, `ACCOUNTANT`, `AP_OFFICER`, `AR_OFFICER`, `BUDGET_ANALYST`, `RISK_MANAGER`, `AUDITOR`, `EXECUTIVE_VIEWER`.
- **12 Action**: `view`, `create`, `update`, `delete`, `submit`, `approve`, `reject`, `export`, `reconcile`, `lock`, `unlock`, `administer`.
- **Isolasi Lintas Perusahaan**: Setiap permintaan API wajib menyertakan `tenantId` (dan `companyId` opsional). Pengguna lingkup `COMPANY` ditolak (`403 Forbidden`) saat mengakses perusahaan lain dan penolakan dicatat di `audit_logs`.

## 4. Pengujian Otomatis (`npm test`)
- `src/tests/financialEngine.test.ts`: Menguji seluruh formula Cash Position, Hybrid Cash Flow (Direct vs Indirect), DSO/DPO/DIO/CCC, Bunga 360/365, DSCR, Budget Variance, FX Conversion, Break-Even, Scenario Simulation 6–36 bulan, dan Macro Impact Scoring.
- `src/tests/apiSecurityIntegration.test.ts`: Menguji alur bootstrap admin, lock bootstrap ganda (`409`), penolakan sesi tidak valid (`401`), isolasi lintas perusahaan (`403`), Maker-Checker (`403` self-approve, `200` checker approve), Period Lock (`423`), dan validasi anti-SSRF.

## 5. Prosedur Deployment, Backup & Rollback
1. **Environment Variables**: Salin `.env.example` dan atur `GEMINI_API_KEY`, `SESSION_SECRET` (min 32 karakter acak), dan konfigurasi Supabase bila memigrasikan database ke Supabase Cloud.
2. **Migrasi Database**: Jalankan migrasi `supabase/migrations/0001..0003` secara berurutan pada Supabase SQL Editor / Supabase CLI (`supabase db push`). Jangan mengubah berkas migrasi lama.
3. **Health & Readiness**: Verifikasi `GET /api/health` dan `GET /api/ready`.
4. **Backup & Rollback**: Lakukan snapshot berkala pada database (`data/ctms.db` atau Supabase Point-in-Time Recovery). Untuk rollback aplikasi, kembalikan ke tag rilis sebelumnya dan gunakan migrasi SQL kompensasi maju (forward-only migration).
