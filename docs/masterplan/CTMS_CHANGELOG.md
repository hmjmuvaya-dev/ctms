# CTMS Enterprise — Changelog

All notable verified repository changes are documented below.

## [0.0.0] — 2026-12-08
### Added
- **Module 11 — Financial Control Tower (`/api/control-tower/*` & sidebar `control-tower`):**
  - 10 live monitoring panels: Cash, Payment, Collection, Reconciliation, Approval, Liquidity, Exceptions, Compliance, Audit, and Data Quality.
  - Strict **7-stage Exception Lifecycle** (`DETECTED → CLASSIFIED → ASSIGNED → UNDER_REVIEW → RESOLVED → VERIFIED → CLOSED`) with server-side transition enforcement and **Segregation of Duties** blocking resolver self-verification.
  - Idempotent operational auto-scan (`POST /api/control-tower/scan`).
  - Paired migrations `src/server/db/migrations/0019_control_tower_exceptions.sql` and `supabase/migrations/0042_control_tower_exceptions.sql` (100% RLS coverage + append-only event immutability triggers).
- **Module 10 — Governed AI Treasury Copilot & Explainable Anomaly Detection:**
  - 6 explainable, non-accusatory statistical anomaly rules with 1-click idempotent escalation to Exception Center.
  - Grounded Copilot Q&A covering 8 core treasury intents + executive summary, prompt sanitization, optional live Gemini narrative fallback, and tenant-isolated audit history (`ai_copilot_queries`).
- **Part 14 — 16 Living Master Documents** generated from real codebase inspection under `docs/masterplan/`.
- **Integration & Security Test Suite:** `src/tests/controlTowerAndCopilot.test.ts` (+7 tests → 21 suites, 136 tests total).

### Changed
- Standardized Indonesian Rupiah formatting globally to **EYD V** (`Rp1.500.000`, `-Rp1.250.000`, `Rp0`, compact `M`/`T`, separated `JPY` from `IDR`, fixed Recharts axis scale labels, PDF 1.4 cells, 30 report previews, and search outputs).
- Updated `FinancialControlTowerView` to lazy-load via `React.lazy` preserving PWA bundle limits.
- Merged 52 Master Prompt modules (193 groups, 1,353 submodules), Dashboards 15–18, 40 ECharts registry, Global Search modal, and binary PDF 1.4 report exporter while preserving `MASTER_AUDIT_CATALOG` at strictly 8 phases / 66 modules / 998 submodules.

### Fixed
- Aligned `FORECAST_TREND` Copilot query with `forecast_versions` joined to `forecast_models` (`version_label`, `granularity`, `currency_code`, `approval_status`).
- Aligned `OVERDUE_RECEIVABLES` customer name column to `c.customer_name`.
- Wrapped async Copilot route handler in `try/catch` for clean JSON error responses under Express 4.
- Fixed `resolveScopeCompanyIds` property reference (`selectedCompanyId`).
