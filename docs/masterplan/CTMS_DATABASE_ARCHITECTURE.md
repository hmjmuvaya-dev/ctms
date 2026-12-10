# CTMS Enterprise — Database Architecture

- **Last Verified Against Repository:** 2026-12-08
- **SQLite Runtime Engine:** Node.js built-in `node:sqlite` (`DatabaseSync`), WAL mode, `PRAGMA foreign_keys = ON`.
- **Cloud Production Parity:** Supabase PostgreSQL with 100% Row-Level Security (RLS) coverage.

## 1. Inventory Totals
| Engine | Migrations | `CREATE TABLE` | Indexes | Triggers | RLS Policies |
| --- | ---: | ---: | ---: | ---: | ---: |
| SQLite (`src/server/db/migrations/`) | 19 | 214 | 98 | 6 | N/A (enforced in Express `resolveScopeCompanyIds`) |
| Supabase PostgreSQL (`supabase/migrations/`) | 42 | 204 | Managed in SQL | 5 | 159 (`113` tables enabled) |

## 2. SQLite Migration Timeline (19 files)
- `0001_initial_schema.sql` (24 table definitions)
- `0002_phase1_enterprise_foundation.sql` (22 table definitions)
- `0003_seed_rbac_roles.sql` (0 table definitions)
- `0004_phase2_treasury.sql` (16 table definitions)
- `0005_phase2_ar_ap.sql` (20 table definitions)
- `0006_phase2_inventory_working_capital.sql` (8 table definitions)
- `0007_phase2_budgeting_forecasting_currency.sql` (17 table definitions)
- `0008_phase2_industry_scenario_analytics_rbac.sql` (24 table definitions)
- `0009_user_pin_auth.sql` (0 table definitions)
- `0010_phase3_enterprise_suite.sql` (29 table definitions)
- `0011_phase1_completeness.sql` (4 table definitions)
- `0012_phase2_comprehensive.sql` (8 table definitions)
- `0013_phase3_phase4_completeness.sql` (11 table definitions)
- `0014_phase6_backup_dr_connectors.sql` (4 table definitions)
- `0015_dashboard_personalization.sql` (1 table definitions)
- `0016_uwsae_audit_engine.sql` (3 table definitions)
- `0017_module_inventory_audit.sql` (13 table definitions)
- `0018_enterprise_master_modules.sql` (7 table definitions)
- `0019_control_tower_exceptions.sql` (3 table definitions)

## 3. Supabase PostgreSQL Migration Timeline (42 files)
- `0001_core_tenant_organization.sql` (7 table definitions)
- `0002_financial_core_and_audit.sql` (6 table definitions)
- `0003_rls_and_indexes.sql` (0 table definitions)
- `0004_organization_structure_extensions.sql` (5 table definitions)
- `0005_user_assignments_and_memberships.sql` (3 table definitions)
- `0006_rbac_roles_and_permissions.sql` (4 table definitions)
- `0007_currency_and_exchange_rates_extensions.sql` (1 table definitions)
- `0008_financial_master_data.sql` (6 table definitions)
- `0009_bank_accounts_security_extensions.sql` (0 table definitions)
- `0010_cash_transactions_lifecycle_extensions.sql` (0 table definitions)
- `0011_cash_position_snapshots.sql` (1 table definitions)
- `0012_approval_foundation.sql` (2 table definitions)
- `0013_audit_logs_append_only_extensions.sql` (0 table definitions)
- `0014_rls_helper_functions.sql` (0 table definitions)
- `0015_rls_policies_phase1.sql` (0 table definitions)
- `0016_indexes_and_constraints_phase1.sql` (0 table definitions)
- `0017_seed_reference_data.sql` (0 table definitions)
- `0018_phase2_extension_boundaries.sql` (1 table definitions)
- `0019_phase2_treasury.sql` (16 table definitions)
- `0020_phase2_ar.sql` (10 table definitions)
- `0021_phase2_ap.sql` (10 table definitions)
- `0022_phase2_inventory_wc.sql` (8 table definitions)
- `0023_phase2_budget_planning.sql` (14 table definitions)
- `0024_phase2_currency_extensions.sql` (3 table definitions)
- `0025_phase2_industry_scenarios.sql` (15 table definitions)
- `0026_phase2_analytics_reports.sql` (9 table definitions)
- `0027_rls_policies_phase2.sql` (0 table definitions)
- `0028_indexes_constraints_phase2.sql` (0 table definitions)
- `0029_user_pin_auth.sql` (0 table definitions)
- `0030_phase3_gemini_macro_intelligence.sql` (13 table definitions)
- `0031_phase3_risk_ews_approval_consolidation.sql` (12 table definitions)
- `0032_phase3_reporting_import_connectors_rls.sql` (4 table definitions)
- `0033_phase1_completeness.sql` (4 table definitions)
- `0034_phase2_comprehensive.sql` (8 table definitions)
- `0035_phase3_phase4_completeness.sql` (11 table definitions)
- `0036_phase6_backup_dr_connectors.sql` (4 table definitions)
- `0037_dashboard_personalization.sql` (1 table definitions)
- `0038_uwsae_audit_engine.sql` (3 table definitions)
- `0039_enable_remaining_rls.sql` (0 table definitions)
- `0040_module_inventory_audit.sql` (13 table definitions)
- `0041_enterprise_master_modules.sql` (7 table definitions)
- `0042_control_tower_exceptions.sql` (3 table definitions)

## 4. Immutability & Append-Only Triggers
### SQLite Triggers (6)
- `trg_audit_logs_no_update` (`0011_phase1_completeness.sql`)
- `trg_audit_logs_no_delete` (`0011_phase1_completeness.sql`)
- `trg_audit_history_no_update` (`0017_module_inventory_audit.sql`)
- `trg_audit_history_no_delete` (`0017_module_inventory_audit.sql`)
- `trg_fin_exc_events_no_update` (`0019_control_tower_exceptions.sql`)
- `trg_fin_exc_events_no_delete` (`0019_control_tower_exceptions.sql`)

### PostgreSQL Triggers (5)
- `on_auth_user_created` (`0005_user_assignments_and_memberships.sql`)
- `trg_audit_logs_immutable` (`0013_audit_logs_append_only_extensions.sql`)
- `trg_approval_history_immutable` (`0031_phase3_risk_ews_approval_consolidation.sql`)
- `trg_pg_audit_history_immutable` (`0040_module_inventory_audit.sql`)
- `trg_fin_exc_events_no_update` (`0042_control_tower_exceptions.sql`)

## 5. Module 10 & 11 Schema Highlights (`0019` / `0042`)
- **`financial_exceptions`**: Unified exception register with 7-stage `CHECK` constraint (`DETECTED`, `CLASSIFIED`, `ASSIGNED`, `UNDER_REVIEW`, `RESOLVED`, `VERIFIED`, `CLOSED`), unique idempotency `fingerprint` (per active record), `Decimal` string `amount_decimal`, and explicit `resolved_by`, `verified_by`, `closed_by` columns supporting Segregation of Duties.
- **`financial_exception_events`**: Append-only audit log of every exception state transition, evidence reference, actor email, and super-admin emergency `sod_override_reason`. Protected from `UPDATE`/`DELETE` by database triggers in both SQLite and PostgreSQL.
- **`ai_copilot_queries`**: Tenant-isolated audit table recording every Copilot prompt, intent classification, `answer_mode` (`DETERMINISTIC_GROUNDED`, `GEMINI_GROUNDED`, `INSUFFICIENT_DATA`), confidence, source tables JSON, model ID, prompt version, and correlation ID.

## 6. Monetary Precision Policy
All monetary columns are stored as exact decimal text strings (`*_decimal TEXT`) in SQLite and `NUMERIC` / exact text in PostgreSQL, parsed exclusively through `Decimal.js` (`src/lib/financial-engine/decimalUtils.ts`) to prevent IEEE-754 floating-point drift.

---
> **Sinkronisasi Metrik Terverifikasi (2026-12-08):** 155 file TS/TSX (125,702 LOC) · **12 file rute / 316 endpoint** · **20 migrasi SQLite** (217 tabel unik, 8 trigger) · **43 migrasi Supabase PG** (207 tabel unik, **100% RLS**, 167 explicit policies) · **203 tabel bersama (100% core parity)** · **31 formula** · **15 peran RBAC** · **22 suite Vitest / 150 uji lulus**. Lihat laporan terbaru di `CTMS_FINAL_COMPLETION_REPORT.md`.
