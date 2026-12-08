# Skema Database Phase 1

## 1. Migrasi Runtime SQLite (`src/server/db/migrations/`)
1. `0001_initial_schema.sql`: Tabel inti multi-tenant (`tenants`, `corporate_groups`, `companies`, `branches`, `departments`, `fiscal_periods`, `exchange_rates`, `users`, `user_sessions`, `memberships`, `bank_accounts`, `cash_transactions`, `treasury_instruments`, `ar_ap_items`, `budgets`, `financial_statement_inputs`, `scenarios`, `assumptions`, `macro_indicators`, `audit_logs`).
2. `0002_phase1_enterprise_foundation.sql`:
   - Master Data: `currencies` (8 ISO: IDR, USD, SGD, EUR, JPY, CNY, AUD, GBP), `bank_master`, `cash_flow_categories` (15 kategori), `transaction_categories`, `account_categories`, `payment_methods`, `counterparty_master`.
   - Organisasi Tambahan: `legal_entities`, `business_units`, `cost_centers`, `profit_centers`, `fiscal_years`.
   - RBAC & Penugasan: `roles`, `permissions`, `role_permissions`, `user_role_assignments`, `user_branch_assignments`, `password_reset_tokens`.
   - Snapshot & Approval Foundation: `cash_position_snapshots`, `approval_requests`, `approval_actions`.
   - Ekstensi kolom pada `bank_accounts` (`account_number_encrypted`, `account_number_masked`, `opening_balance_decimal`, `opening_balance_date`, `status`) dan rebuild `cash_transactions` untuk mendukung status `DRAFT | SUBMITTED | PENDING_APPROVAL | APPROVED | REJECTED | CANCELLED`, `transaction_number`, `value_date`, `reversal_of_id`.
3. `0003_seed_rbac_roles.sql`: Seed 15 peran enterprise ke tabel `roles` dan 18 izin dasar ke `permissions`.

## 2. Migrasi PostgreSQL / Supabase (`supabase/migrations/`)
18 file berurutan (`0001`–`0018`):
- `0001`–`0003`: Struktur inti organisasi, keuangan, audit, serta RLS & indeks awal.
- `0004`–`0008`: Ekstensi organisasi, `user_assignments`, katalog RBAC, kurs, dan master data finansial.
- `0009`–`0012`: Enkripsi/masking `bank_accounts`, lifecycle `cash_transactions`, `cash_position_snapshots`, dan pondasi `approval_requests`/`approval_actions`.
- `0013`–`0016`: Trigger immutability `prevent_audit_log_mutation()` pada `audit_logs`, fungsi helper RLS `SECURITY DEFINER`, kebijakan RLS Phase 1 (`USING` + `WITH CHECK`), dan constraint/indeks komposit.
- `0017`–`0018`: Seed data referensi resmi & boundary komentar ekstensi Phase 2.
