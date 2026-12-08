# Phase 2 Testing & Verification Report

Laporan ini mencatat hasil pengujian faktual yang benar-benar dijalankan pada lingkungan kerja CTMS Enterprise.

## 1. Perintah Pengujian yang Dijalankan
- `npx tsc --noEmit` — Pemeriksaan tipe TypeScript seluruh proyek (frontend React + backend Express + financial engines).
- `npm test` (`vitest run`) — Eksekusi suite unit test dan integration test API + SQLite.

## 2. Hasil Aktual Test Suite (`vitest run`)
- **Total File Pengujian**: `6 passed (6)`
- **Total Kasus Uji**: `25 passed (25)` | `0 failed`
- **Durasi Eksekusi**: `7.56s`

Rincian per berkas pengujian:
1. `src/tests/financialEngine.test.ts` — **6 tests passed** (`35ms`): validasi deterministik engine Phase 1 (kas tersedia, OCF Direct/Indirect, DSO/DPO/DIO/CCC, DSCR/WAvg Debt Rate, BEP & Health Score, Macro Impact Score).
2. `src/tests/databaseSchema.test.ts` — **2 tests passed** (`92ms`): verifikasi inisialisasi skema SQLite, foreign keys, serta keberadaan skrip migrasi Supabase PostgreSQL.
3. `src/tests/apiSecurityIntegration.test.ts` — **5 tests passed** (`612ms`): isolasi multi-tenant & cross-company, kontrol Maker-Checker, lock periode fiskal, RBAC enforcement, serta sanitasi audit log.
4. `src/tests/e2eWorkflow.test.ts` — **1 test passed** (`725ms`): alur end-to-end Phase 1 mulai bootstrap admin, org/branch, rekening bermasker, transaksi `DRAFT -> SUBMIT -> APPROVE`, snapshot, hingga audit log.
5. `src/tests/phase2FinancialEngine.test.ts` — **5 tests passed** (`56ms`):
   - Deposito (Simple vs Monthly compounding, PPh 20%, penalti pencairan dini).
   - 5 metode amortisasi pinjaman (`EQUAL_PRINCIPAL`, `ANNUITY`, `BULLET`, `INTEREST_ONLY`, `CUSTOM`) + grace period dengan saldo akhir `0.00` + Debt Roll-Forward.
   - Eksposur FX & dampak shock `+10%`, aging 6-bucket berbasis `referenceDate`, collection forecast terjaga, valuasi persediaan `FIFO` vs `WEIGHTED_AVERAGE` beserta deteksi kekurangan stok.
   - Simulasi pergeseran jadwal bayar AP, target WC Requirement (`DSO/DIO/DPO`), proyeksi kas 13 minggu + rekonsiliasi Indirect, matriks sensitivitas terukur (`<= 49` sel), serta evaluasi status KPI industri.
6. `src/tests/phase2Integration.test.ts` — **6 tests passed** (`994ms`):
   - Verifikasi 8 migrasi runtime SQLite (`schema_migrations`) dan >= 28 file migrasi Supabase PostgreSQL (`0001`–`0028`).
   - Bootstrap tenant Phase 2 + pembuatan user terbatas (`AR_OFFICER`, `ACCOUNTANT` company-scoped).
   - Alur Treasury Phase 2: impor CSV statement + skip duplikat fingerprint, penolakan approve rekonsiliasi dengan selisih tanpa catatan (`400`) -> approve `LOCKED` (`200`), pembuatan deposito, pinjaman `EQUAL_PRINCIPAL`, dan pembayaran roll-forward (`1100000000.00`).
   - Alur AR/AP/Inventory: penerimaan parsial AR (`PARTIALLY_PAID`), pembuatan vendor dengan enkripsi rekening (memastikan `bank_account_encrypted` dan nomor asli tidak bocor di API JSON), deteksi duplikat faktur AP (`409`), dan mutasi stok `FIFO`.
   - Siklus anggaran `Draft -> Submit -> Approve -> Publish -> Lock` beserta pemblokiran transisi langsung pasca-lock (`400`), proyeksi 13 minggu, matriks sensitivitas server-side, serta verifikasi seluruh 18 laporan kanonik (`definitions`, JSON `LOAN_SCHEDULE`, CSV `TREASURY_POSITION`, dan binary OpenXML XLSX `PK` header untuk `BUDGET_VS_ACTUAL`).
   - Pengujian keamanan negatif Phase 2: `401` unauthenticated, `403` akses lintas perusahaan, `403` export tidak berizin, dan `403` approval anggaran oleh role tidak berwenang.

## 3. Catatan Cakupan & Batasan Lingkungan
- Seluruh pengujian database runtime dan integrasi API dijalankan terhadap SQLite lokal (`node:sqlite`) dan server Express lokal.
- Eksekusi SQL migrasi `0019`–`0028` serta uji RLS JWT langsung terhadap instance PostgreSQL/Supabase ter-host belum dijalankan pada lingkungan sandbox ini dan disiapkan sebagai langkah deployment terkelola.
