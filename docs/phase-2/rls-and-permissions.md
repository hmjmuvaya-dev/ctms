# RLS Policies & RBAC Permissions Matrix (Phase 2)

## 1. Kontrol RBAC Aplikasi (`src/config/rbac.ts` & `permissions`)
Migrasi `0008_phase2_industry_scenario_analytics_rbac.sql` menambahkan 39 permission codes formal ke tabel `permissions` dan `role_permissions`:
- **Treasury**: `treasury.view`, `treasury.create`, `treasury.update`, `treasury.approve`, `treasury.reconcile`, `treasury.export`
- **Account Receivable**: `ar.view`, `ar.create`, `ar.update`, `ar.submit`, `ar.approve`, `ar.export`
- **Account Payable**: `ap.view`, `ap.create`, `ap.update`, `ap.submit`, `ap.approve`, `ap.export`
- **Budgeting**: `budget.view`, `budget.create`, `budget.update`, `budget.submit`, `budget.approve`, `budget.publish`, `budget.lock`
- **Forecasting**: `forecast.view`, `forecast.create`, `forecast.update`, `forecast.submit`, `forecast.approve`, `forecast.publish`
- **Scenarios**: `scenario.view`, `scenario.create`, `scenario.update`, `scenario.run`, `scenario.approve`, `scenario.export`
- **Reporting**: `reporting.view`, `reporting.export`

## 2. Isolasi Perusahaan, Maker-Checker & Perlindungan Data Rahasia
- **Isolasi Perusahaan**: `resolveScopeCompanyIds` dan `checkTenantCompanyPermission` membatasi pengguna ber-scope `COMPANY` hanya pada `companyId` miliknya (akses silang ke perusahaan lain menghasilkan HTTP `403` dan tercatat di `audit_logs` sebagai `ACCESS_DENIED`).
- **Role Terbatas**: `AR_OFFICER` dan `AP_OFFICER` hanya memiliki `reporting.view` (tanpa `reporting.export` maupun `budget.approve`), sehingga percobaan export CSV/XLSX atau persetujuan anggaran ditolak HTTP `403`.
- **Masking Rekening Pemasok & Bank**: Nomor rekening disimpan terenkripsi (`bank_account_encrypted`), tidak pernah dikirim pada response API `loadArApInventoryOverview` maupun report rows, dan disanitasi dengan `[REDACTED]` di audit trail.

## 3. PostgreSQL Row-Level Security (`supabase/migrations/0027_rls_policies_phase2.sql`)
- Seluruh tabel Phase 2 diaktifkan `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`.
- Policy menggunakan helper `auth_has_tenant_role(tenant_id, company_id, permission_code)` (atau tenant/company scope checks) untuk memastikan:
  - Pengguna hanya dapat membaca baris milik tenant dan company yang diotorisasi (`SELECT`).
  - Operasi mutasi (`INSERT`, `UPDATE`) hanya diizinkan pada peran berwenang pada entitas target.
  - Tabel transaksi & snapshot terkunci (`report_runs`, `working_capital_snapshots`, `scenario_results`) bersifat append-only atau dilindungi kontrol lock.
