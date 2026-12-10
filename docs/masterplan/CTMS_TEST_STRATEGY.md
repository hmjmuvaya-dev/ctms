# CTMS Enterprise — Test Strategy & Release Verification Gate

- **Last Verified Against Repository:** 2026-12-08
- **Test Framework:** Vitest v5 (`npx vitest run`)
- **Database Isolation:** Ephemeral in-memory SQLite (`initDatabase(':memory:')`) per suite — never mutates runtime `CTMS_DB_PATH`.

## 1. Automated Test Suite Inventory (21 suites · 136 tests)
1. `src/tests/apiSecurityIntegration.test.ts`
2. `src/tests/controlTowerAndCopilot.test.ts`
3. `src/tests/dataInputModule.test.ts`
4. `src/tests/databaseSchema.test.ts`
5. `src/tests/e2eWorkflow.test.ts`
6. `src/tests/financialEngine.test.ts`
7. `src/tests/masterModulesAndDashboards.test.ts`
8. `src/tests/moduleInventoryAudit.test.ts`
9. `src/tests/networkAndVercelAudit.test.ts`
10. `src/tests/phase1CompleteIntegration.test.ts`
11. `src/tests/phase2Comprehensive.test.ts`
12. `src/tests/phase2FinancialEngine.test.ts`
13. `src/tests/phase2Integration.test.ts`
14. `src/tests/phase3Engine.test.ts`
15. `src/tests/phase3IntegrationSecurityE2E.test.ts`
16. `src/tests/phase3Phase4Complete.test.ts`
17. `src/tests/phase4And6Complete.test.ts`
18. `src/tests/pinAuthIntegration.test.ts`
19. `src/tests/sessionRecovery.test.ts`
20. `src/tests/uwsaeAuditEngine.test.ts`
21. `src/tests/visualDashboardAudit.test.ts`

## 2. Coverage Pillars
- **Financial Math Accuracy:** `Decimal.js` precision, EYD V Rupiah formatting, rounding overflow guards, FX conversion, 31 governed formulas, direct/indirect cash flow reconciliation.
- **State Machine & SoD Security:** Payment maker-checker, fiscal period close locks, reversal immutability, **7-stage Exception Lifecycle**, self-verification rejection (`403 SOD_VIOLATION`), append-only trigger tests (`UPDATE`/`DELETE` throw).
- **Multi-Tenant Isolation:** Isolated rival tenant tokens receive `403`/`404` across operational, enterprise, and Control Tower/Copilot routes.
- **Schema & RLS Parity:** Automated checks verify all 42 Supabase migrations achieve **100% RLS coverage** with zero unprotected tables.
- **AI & Anomaly Safety:** Verified all 8 Copilot intents, prompt sanitization, audit trail creation, non-accusatory anomaly disclaimer, and idempotent escalation.

## 3. Mandatory Release Gate
Before any deployment or tag:
1. `npx vitest run` — **100% pass** (21/21 suites, 136/136 tests).
2. `npm run lint` (`tsc --noEmit`) — **0 TypeScript errors**.
3. `npm run build` — clean Vite + PWA build (main entry chunk below Workbox 5 MiB precache limit).
4. HTTP smoke check on `/api/ready` confirming `migrationsApplied: 19` and `supabaseMigrationsCount: 42`.

---
> **Sinkronisasi Metrik Terverifikasi (2026-12-08):** 155 file TS/TSX (125,702 LOC) · **12 file rute / 316 endpoint** · **20 migrasi SQLite** (217 tabel unik, 8 trigger) · **43 migrasi Supabase PG** (207 tabel unik, **100% RLS**, 167 explicit policies) · **203 tabel bersama (100% core parity)** · **31 formula** · **15 peran RBAC** · **22 suite Vitest / 150 uji lulus**. Lihat laporan terbaru di `CTMS_FINAL_COMPLETION_REPORT.md`.
