# CTMS Enterprise — Automated Database Schema Parity Report

**Tanggal Pemeriksaan:** 2026-12-08  
**Endpoint Langsung:** `GET /api/intelligence/schema-parity`  
**Status Paritas:** `ALIGNED_WITH_INTENTIONAL_DIFFS` (**100% Core Parity · 100% RLS Coverage · 0 Unexplained Gaps**)

## 1. Ringkasan SQLite vs Supabase PostgreSQL
| Metrik | SQLite Runtime (`src/server/db/migrations/`) | Supabase PostgreSQL (`supabase/migrations/`) |
| :--- | :---: | :---: |
| Jumlah File Migrasi | **20** (`0001`–`0020`) | **43** (`0001`–`0043`) |
| Migrasi Terbaru | `0020_financial_intelligence_platform.sql` | `0043_financial_intelligence_platform.sql` |
| Celah Urutan (*Sequence Gaps*) | **0** (nihil) | **0** (nihil) |
| Total Tabel Unik | **217** | **207** |
| Tabel Bersama (*Shared*) | **203** | **203** |
| Jumlah Indeks | **103** | **82** |
| Jumlah Trigger | **8** | **6** |
| Tabel RLS Aktif | N/A (isolasi tenant via app layer) | **207 / 207 (100%)** |
| Pernyataan `CREATE POLICY` Eksplisit | N/A | **167** (+ kebijakan dinamis `FOREACH`) |

## 2. Daftar Trigger *Append-Only* & Sistem
- **SQLite (8):** `trg_audit_logs_no_update`, `trg_audit_logs_no_delete`, `trg_audit_history_no_update`, `trg_audit_history_no_delete`, `trg_fin_exc_events_no_update`, `trg_fin_exc_events_no_delete`, `trg_exec_dec_events_no_update`, `trg_exec_dec_events_no_delete`
- **PostgreSQL (6):** `on_auth_user_created`, `trg_audit_logs_immutable`, `trg_approval_history_immutable`, `trg_pg_audit_history_immutable`, `trg_fin_exc_events_no_update`, `trg_exec_dec_events_no_mutation`

## 3. Klasifikasi Lengkap Perbedaan Tabel (18 tabel, 0 *PARITY_GAP*)
| Tabel | Sisi | Migrasi Sumber | Klasifikasi | Rasional |
| :--- | :--- | :--- | :--- | :--- |
| `ai_analysis_logs` | SQLITE_ONLY | `0001_initial_schema.sql` | `LEGACY_COMPAT_TABLE` | Phase 1 SQLite analyst log kept for backward compatibility; superseded by ai_recommendations & ai_copilot_queries. |
| `ar_ap_items` | SQLITE_ONLY | `0001_initial_schema.sql` | `LEGACY_COMPAT_TABLE` | Phase 1 unified AR/AP summary ledger preserved for compatibility alongside normalized customer_invoices & vendor_invoices. |
| `assumptions` | SQLITE_ONLY | `0001_initial_schema.sql` | `LEGACY_COMPAT_TABLE` | Phase 1 scenario assumption table kept alongside normalized forecast_assumptions & scenario_assumptions. |
| `budgets` | SQLITE_ONLY | `0001_initial_schema.sql` | `LEGACY_COMPAT_TABLE` | Phase 1 flat budget ledger preserved alongside budget_models, budget_versions & budget_lines. |
| `cash_transactions_v2` | SQLITE_ONLY | `0002_phase1_enterprise_foundation.sql` | `LEGACY_COMPAT_TABLE` | Transitional SQLite schema upgrade table retained safely without destructive drop. |
| `financial_statement_inputs` | SQLITE_ONLY | `0001_initial_schema.sql` | `LEGACY_COMPAT_TABLE` | Compact statement input store for instant 16-ratio calculations in local runtime. |
| `forecast_snapshots` | SQLITE_ONLY | `0001_initial_schema.sql` | `LEGACY_COMPAT_TABLE` | Phase 1 snapshot cache retained alongside forecast_versions & forecast_periods. |
| `macro_intelligence_items` | SQLITE_ONLY | `0001_initial_schema.sql` | `LEGACY_COMPAT_TABLE` | Phase 1 macro feed summary table alongside macro_indicators & macro_observations. |
| `password_reset_tokens` | SQLITE_ONLY | `0002_phase1_enterprise_foundation.sql` | `INTENTIONAL_PLATFORM_DIFF` | Local SQLite reset flow; Supabase Cloud manages password recovery tokens inside auth schema. |
| `scenarios` | SQLITE_ONLY | `0001_initial_schema.sql` | `LEGACY_COMPAT_TABLE` | Phase 1 scenario header preserved alongside scenario_definitions & scenario_runs. |
| `schema_migrations` | SQLITE_ONLY | `0001_initial_schema.sql` | `INTENTIONAL_PLATFORM_DIFF` | Local SQLite migration tracker; Supabase uses managed supabase_migrations.schema_migrations. |
| `system_settings` | SQLITE_ONLY | `0001_initial_schema.sql` | `LEGACY_COMPAT_TABLE` | Local runtime key-value flags; cloud parity uses tenant_settings & security_policies. |
| `user_sessions` | SQLITE_ONLY | `0001_initial_schema.sql` | `INTENTIONAL_PLATFORM_DIFF` | Local SQLite opaque session store; Supabase Cloud manages JWT sessions via GoTrue Auth. |
| `users` | SQLITE_ONLY | `0001_initial_schema.sql` | `INTENTIONAL_PLATFORM_DIFF` | Local SQLite credential store; Supabase Cloud delegates identity to auth.users + public.profiles. |
| `chart_of_accounts_placeholder` | POSTGRES_ONLY | `0018_phase2_extension_boundaries.sql` | `LEGACY_COMPAT_TABLE` | Early Phase 1 Supabase bootstrap stub superseded by full chart_of_accounts table. |
| `profiles` | POSTGRES_ONLY | `0002_financial_core_and_audit.sql` | `INTENTIONAL_PLATFORM_DIFF` | Supabase auth.users companion profile table; mapped to local SQLite users table. |
| `tenant_memberships` | POSTGRES_ONLY | `0005_user_assignments_and_memberships.sql` | `INTENTIONAL_PLATFORM_DIFF` | Supabase RLS tenant membership relation; mapped to SQLite memberships table. |
| `user_company_assignments` | POSTGRES_ONLY | `0005_user_assignments_and_memberships.sql` | `INTENTIONAL_PLATFORM_DIFF` | Supabase RLS company assignment mapping; mapped to SQLite memberships scope. |

## 4. Keputusan Arsitektur (ADR-001: Tanpa Dual-Write Otomatis)
SQLite (`node:sqlite` WAL) adalah **satu-satunya runtime database otoritatif** pada lingkungan lokal/preview saat ini. Migrasi Supabase PostgreSQL (`0001`–`0043`) dipelihara dalam paritas 100% untuk *deployment* cloud produksi. Sistem **sengaja tidak melakukan dual-write otomatis** guna mencegah *split-brain*, transaksi parsial, dan inkonsistensi saldo kas.
