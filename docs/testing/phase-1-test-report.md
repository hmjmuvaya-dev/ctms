# Laporan Pengujian Phase 1 — CTMS Enterprise

## 1. Ringkasan Eksekusi Terverifikasi

| Suite / Gate | Perintah | Status | Detail Hasil Aktual |
|---|---|---|---|
| Unit & Financial Engine | `npm test` (`src/tests/financialEngine.test.ts`) | **PASSED** | 6/6 test passed (Cash Position, Cut-off Ledger, Missing FX `UNAVAILABLE`, Direct/Hybrid Cash Flow, Treasury Interest, Scenario & Macro) |
| Database Schema & Migrations | `npm test` (`src/tests/databaseSchema.test.ts`) | **PASSED** | 2/2 test passed (Clean SQLite `0001..0003`, 8 currencies, 7+ banks, 15 cash flow categories, 15 RBAC roles, FK rejection, Audit redaction, 18 Supabase `.sql` files verified) |
| API Security & RBAC Integration | `npm test` (`src/tests/apiSecurityIntegration.test.ts`) | **PASSED** | 5/5 test passed (Bootstrap lock, `401` unauth, Cross-company `403`, Maker-Checker self-approve `403`, Fiscal Period Lock `423`, SSRF URL guard) |
| E2E API Business Workflow | `npm test` (`src/tests/e2eWorkflow.test.ts`) | **PASSED** | 1/1 test passed (Full 11-stage workflow: Bootstrap -> Branch -> Maker/Viewer -> Masked Bank -> DRAFT -> SUBMIT -> APPROVE -> Cash Position Snapshot -> Direct Cash Flow -> Reverse -> Audit -> Period Lock) |
| TypeScript Strict Check | `npm run typecheck` (`tsc --noEmit`) | **PASSED** | Exit code 0, 0 error |
| Production Bundle Build | `compile_applet` (`vite build --minify false`) | **PASSED** | Bundle berhasil dibangun (`dist/`) + PWA Workbox manifest |
| Static Security Grep | `grep -rnE "dangerouslySetInnerHTML\|eval\(\|..."` | **PASSED** | 0 temuan berbahaya pada `src/` dan `server.ts` |
| Dependency Audit | `bun audit` | **INFO (2 Moderate)** | 2 advisori moderate transitif pada `vite-plugin-pwa > workbox-build > glob@11.1.0 & minimatch` (build-time only) |
| Live Supabase Cloud RLS JWT Test | — | **BLOCKED** | Tidak ada kredensial proyek Supabase Cloud aktif (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) di lingkungan sandbox ini |
| Headless Browser Playwright E2E | — | **BLOCKED** | Binary browser Playwright/Chromium tidak tersedia pada container sandbox runtime |

## 2. Total Skor Pengujian Otomatis Lokal
- **Total File Test Vitest**: 4 / 4 file passed
- **Total Test Case Terverifikasi**: 14 / 14 passed (`0` skipped, `0` failed)
