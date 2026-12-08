# API Contracts Phase 2 (REST Endpoints & Validation)

Seluruh endpoint Phase 2 dipasang di bawah prefix `/api/phase2/*` (ditambah kompatibilitas `/api/*` Phase 1) melalui `src/server/routes/phase2Routes.ts`. Semua endpoint dilindungi middleware `requireAuth(db)` dan verifikasi izin RBAC + scope perusahaan (`checkTenantCompanyPermission` / `resolveScopeCompanyIds`).

## 1. Treasury & Cash Management
- `GET /api/phase2/treasury/overview?tenantId=&companyId=` (`treasury.view`)
  Mengembalikan `bankBalances`, `bankTransactions`, `reconciliations`, `deposits`, `creditFacilities`, `loans`, `loanSchedules`, `cashPoolingRules`, `fxExposures`, `treasuryLimits`.
- `PATCH /api/phase2/treasury/bank-accounts/:id` (`cash.update`)
  Update nama rekening, status `ACTIVE|INACTIVE`, saldo `restrictedDecimal`, `blockedDecimal`, `minimumOperatingDecimal`.
- `POST /api/phase2/treasury/statements/import` (`treasury.view` bila `previewOnly=true`, `treasury.reconcile` untuk import aktual)
  Import mutasi CSV dengan mapping kolom fleksibel, deduplikasi fingerprint SHA-256, dan auto-match ke `cash_transactions`.
- `POST /api/phase2/treasury/reconciliations` (`treasury.reconcile`)
  Membuat/memperbarui rekonsiliasi periode rekening bank dan mengembalikan `id`, `reconciledDifference`, dan `status`.
- `POST /api/phase2/treasury/reconciliations/:id/match` (`treasury.reconcile`)
  Manual/partial match mutasi bank terhadap transaksi kas.
- `POST /api/phase2/treasury/reconciliations/:id/approve` (`treasury.approve`)
  Persetujuan & lock (`lock: true`). Menolak `400 TRANSACTION_INVALID_STATE` bila ada selisih > `0.01` tanpa catatan penjelasan.
- `POST /api/phase2/treasury/deposits` (`treasury.create`)
  Membuat deposito berjangka beserta jadwal bunga bersih setelah pajak.
- `POST /api/phase2/treasury/loans` (`treasury.create`)
  Membuat pinjaman dengan 5 pilihan metode amortisasi + grace period dan menghasilkan seluruh baris `loan_schedules`.
- `POST /api/phase2/treasury/loans/:id/repayment` (`treasury.update`)
  Mencatat pembayaran pokok/bunga/fee dan menghitung `calculateDebtRollForward`.
- `POST /api/phase2/treasury/fx-exposures` (`treasury.create`)
  Menyimpan posisi aset/liabilitas valas, persentase hedge, dan dampak shock `+10%`.

## 2. Working Capital (AR / AP / Inventory)
- `GET /api/phase2/wc/overview?tenantId=&companyId=&referenceDate=` (`working_capital.view`)
- `POST /api/phase2/wc/customers` (`ar.create`)
- `POST /api/phase2/wc/ar-invoices` (`ar.create`)
- `POST /api/phase2/wc/ar-receipts` (`ar.update`) — alokasi parsial/penuh ke faktur (`PAID` / `PARTIALLY_PAID`).
- `POST /api/phase2/wc/vendors` (`ap.create`) — mengenkripsi nomor rekening dan hanya mengembalikan `bankAccountMasked`.
- `POST /api/phase2/wc/ap-invoices` (`ap.create`) — mengembalikan `409 DUPLICATE_RECORD` bila kombinasi `(company_id, vendor_id, invoice_number)` duplikat.
- `POST /api/phase2/wc/ap-payments` (`ap.update`)
- `POST /api/phase2/wc/payment-simulate` (`ap.view`) — simulasi pergeseran tanggal pembayaran.
- `POST /api/phase2/wc/inventory/items` (`working_capital.create`)
- `POST /api/phase2/wc/inventory/movements` (`working_capital.update`) — revaluasi `FIFO` atau `WEIGHTED_AVERAGE`.
- `POST /api/phase2/wc/requirement-simulate` (`working_capital.view`) — simulasi target `DSO/DIO/DPO`.

## 3. Budgeting, Forecasting, Scenarios, Industry & 18 Reports
- `GET /api/phase2/budgeting/overview?tenantId=&companyId=` (`budget.view`)
- `POST /api/phase2/budgeting/versions` (`budget.create`)
- `POST /api/phase2/budgeting/versions/:id/transition` (aksi: `SUBMIT`, `REVIEW`, `APPROVE`, `REJECT`, `PUBLISH`, `LOCK`, `REOPEN`, `COPY` dengan otoritas granular `budget.*`).
- `POST /api/phase2/forecasting/generate` (`forecast.create`) — proyeksi 13 minggu / hybrid berbasis data DB.
- `POST /api/phase2/scenarios/execute` (`scenarios.run`)
- `POST /api/phase2/scenarios/sensitivity` (`scenarios.run`, batas <= 7 langkah per sumbu)
- `GET /api/phase2/industries/company?tenantId=&companyId=&currency=` (`analysis.view`)
- `POST /api/phase2/industries/company/drivers` (`organization.update`)
- `GET /api/phase2/reports/definitions` (authenticated) — daftar 18 laporan kanonik.
- `GET /api/phase2/reports/generate?tenantId=&companyId=&reportCode=&currency=&periodCode=&referenceDate=` (`reporting.view`)
- `GET /api/phase2/reports/export?...&format=csv|xlsx` (`reporting.export`)
