# CTMS Enterprise — Automated Test & Validation Report

**Tanggal Eksekusi:** 2026-12-08  
**Runner:** Vitest `v5.1.2` (`npx vitest run --reporter=dot`)  
**Hasil Keseluruhan:** **22 / 22 Test Files PASSED · 150 / 150 Tests PASSED (0 Failed, 0 Skipped)**  
**Benchmark 1.000 Transaksi Multi-Mata Uang:** Executive Overview **35,4 ms** · Hybrid Forecast **8,6 ms** · Scenario Compare **4,1 ms**

## Daftar 22 Suite Pengujian Terverifikasi (`src/tests/`)
| # | Berkas Suite | Status |
| ---: | :--- | :---: |
| 1 | `src/tests/apiSecurityIntegration.test.ts` | **PASS** |
| 2 | `src/tests/controlTowerAndCopilot.test.ts` | **PASS** |
| 3 | `src/tests/dataInputModule.test.ts` | **PASS** |
| 4 | `src/tests/databaseSchema.test.ts` | **PASS** |
| 5 | `src/tests/e2eWorkflow.test.ts` | **PASS** |
| 6 | `src/tests/financialEngine.test.ts` | **PASS** |
| 7 | `src/tests/financialIntelligenceAndGolden.test.ts` | **PASS** |
| 8 | `src/tests/masterModulesAndDashboards.test.ts` | **PASS** |
| 9 | `src/tests/moduleInventoryAudit.test.ts` | **PASS** |
| 10 | `src/tests/networkAndVercelAudit.test.ts` | **PASS** |
| 11 | `src/tests/phase1CompleteIntegration.test.ts` | **PASS** |
| 12 | `src/tests/phase2Comprehensive.test.ts` | **PASS** |
| 13 | `src/tests/phase2FinancialEngine.test.ts` | **PASS** |
| 14 | `src/tests/phase2Integration.test.ts` | **PASS** |
| 15 | `src/tests/phase3Engine.test.ts` | **PASS** |
| 16 | `src/tests/phase3IntegrationSecurityE2E.test.ts` | **PASS** |
| 17 | `src/tests/phase3Phase4Complete.test.ts` | **PASS** |
| 18 | `src/tests/phase4And6Complete.test.ts` | **PASS** |
| 19 | `src/tests/pinAuthIntegration.test.ts` | **PASS** |
| 20 | `src/tests/sessionRecovery.test.ts` | **PASS** |
| 21 | `src/tests/uwsaeAuditEngine.test.ts` | **PASS** |
| 22 | `src/tests/visualDashboardAudit.test.ts` | **PASS** |

## Cakupan Suite Baru (`financialIntelligenceAndGolden.test.ts` — 14 Uji)
1. Verifikasi tabel & trigger *append-only* SQLite `0020` serta paritas RLS & trigger Supabase `0043`.
2. Verifikasi endpoint `GET /api/intelligence/schema-parity` (20 SQLite, 43 PG, 0 gap, 100% RLS, 100% core parity).
3. Verifikasi endpoint `GET /api/intelligence/system-metadata` (31 formula, 15 RBAC, 12 file rute, 316+ endpoint, katalog 8/66/998).
4. Golden Test: presisi IDR sangat besar (`999999999999999.25 + 0.75 = 1000000000000000.00`) + persistensi bukti & audit log.
5. Golden Test: deteksi varians *expected vs actual*.
6. Golden Test: *zero denominator guard* (`WORKING_CAPITAL_CYCLE`, `BREAK_EVEN`, `TREASURY_INTEREST`).
7. Golden Test: saldo negatif, basis hari 366 (kabisat) & 360, serta pajak bunga deposito 20%.
8. Golden Test: format Rupiah **EYD V** (`Rp1.500.000`, `-Rp1.250.000`, `Rp0`, `Rp999.999.999.999.999`).
9. Cash Pooling Optimizer: pencocokan *greedy* surplus→defisit, *checklist* PMK 172/2023 & PPh 23, tanpa mutasi saldo rekening.
10. Financial Digital Twin: simulasi *what-if* deterministik (`SIMULATION`, 7 node, 3 covenant) tanpa mutasi ledger.
11. Executive Decision Center: skor berbobot Part 20 (25/20/20/15/10/10), *state machine*, blokir self-approval SoD (`403 SOD_VIOLATION`), persetujuan `GROUP_CFO` independen, dan trigger anti-`UPDATE`/`DELETE`.
12. Integration Ops Center: 10 konektor jujur (`BANK_H2H_OPEN_BANKING = CREDENTIAL_GATED`).
13. Isolasi lintas-tenant ketat (termasuk pemblokiran referensi `companyId` milik tenant lain oleh peran `GROUP`).
14. Penolakan `401` untuk permintaan tanpa autentikasi.
