# Arsitektur Akhir CTMS Enterprise (Tahap 1 + Tahap 2 + Tahap 3)

## 1. Ringkasan Lapisan Arsitektur
CTMS Enterprise menggunakan arsitektur **Full-Stack TypeScript Monorepo**:
- **Frontend SPA**: React 19 + Vite 8 + Tailwind CSS v4 + Lucide Icons, tanpa penyimpanan token di `localStorage`/`sessionStorage` (token Bearer disimpan di memori aplikasi).
- **Backend API**: Express 4 (`server.ts`, `src/server/appFactory.ts`) berjalan di port `3000`, melayani seluruh endpoint `/api/*` dengan CORS whitelist ketat (`APP_URL`, `localhost:3000`, same-origin), header keamanan HTTP, korelasi `X-Correlation-Id`, dan telemetri latensi/insiden (`operational_telemetry`).
- **Mesin Perhitungan Keuangan Deterministik**: `decimal.js` pada `src/lib/financial-engine/` (`calculations.ts`, `forecastScenarioEngine.ts`, `phase3Engine.ts`, `registry.ts`). Tidak ada aritmetika floating-point biner untuk nominal uang, saldo kas, rasio DSCR, maupun dampak makro.
- **Database Runtime Lokal**: SQLite (`node:sqlite`, WAL mode) dengan **10 file migrasi terstruktur** (`0001`–`0010`).
- **Migrasi Cloud Produksi (Supabase PostgreSQL)**: **32 file migrasi SQL** pada `/supabase/migrations/` (`0001`–`0032`) lengkap dengan RLS (`tenant_id`), trigger immutable audit, dan skema tabel penuh Tahap 3.

## 2. Daftar Modul Utama
1. **Dasbor Eksekutif** (`ExecutiveDashboardView.tsx`)
2. **Manajemen Kas & Rekonsiliasi** (`CashManagementView.tsx`)
3. **Treasury, Utang, Deposito & FX** (`TreasuryView.tsx`)
4. **Perencanaan, Anggaran & Skenario 36 Bulan** (`PlanningAndScenariosView.tsx`)
5. **AR/AP, Aging & Siklus Kas** (`WorkingCapitalView.tsx`)
6. **Risiko Keuangan, Debt Covenants & Early Warning System** (`RiskManagementView.tsx`)
7. **Pusat Persetujuan Enterprise (Maker–Checker & Limit Otoritas)** (`ApprovalCenterView.tsx`)
8. **Konsolidasi Grup & Eliminasi Intercompany Non-Destruktif** (`ConsolidationView.tsx`)
9. **Template KPI 18 Industri** (`IndustryTemplatesView.tsx`)
10. **Pusat 30 Laporan Resmi (CSV/XLSX/Print PDF) & Wizard Impor CSV/XLSX** (`ReportsCenterView.tsx`)
11. **Intelijen Makro Eksternal & Analis AI Google Gemini** (`MacroAndAiView.tsx`)
12. **Tata Kelola, 15 Role RBAC, Konektor Eksternal & Telemetri** (`GovernanceView.tsx`)

## 3. Prinsip Desain & Keamanan Inti
- **Single Source of Truth**: Seluruh laporan, KPI risiko, EWS, dan konteks AI bersumber dari calculation engine dan query terotorisasi.
- **Autentikasi User & PIN**: Login menggunakan `username` + PIN 4–8 digit (hash PBKDF2-SHA512 per-user salt) dengan proteksi lockout dan sesi HMAC server-side.
- **RBAC 15 Role & Tenant Isolation**: Setiap endpoint memverifikasi keanggotaan tenant, cakupan perusahaan (`GROUP`/`COMPANY`), dan izin modul (`hasRolePermission`).
