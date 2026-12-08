# CTMS Enterprise — Master System Architecture

- **Last Verified Against Repository:** 2026-12-08
- **Runtime:** Node.js (built-in `node:sqlite` `DatabaseSync`) + Express v4 + React 19 SPA (Vite 6 + Tailwind CSS v4 + PWA)

## 1. High-Level Layered Architecture
```
┌─────────────────────────────────────────────────────────────────────────┐
│ React 19 + TypeScript SPA (src/App.tsx · 19 feature modules · Lazy-loaded) │
│ Recharts + Apache ECharts (40 charts) · EYD V Decimal Formatters · PWA     │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ HTTPS / Bearer Token (in-memory only)
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ Express API Gateway (src/server/appFactory.ts)                          │
│ Security Headers · Strict CORS Allowlist · 10MB JSON · Correlation ID   │
│ Telemetry Middleware · JSON 404 & Error Boundary                        │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ 11 Route Modules · 304 REST Endpoints
                                ▼
┌─────────────────────────────────────────────────────────────────────────┐
│ Domain & Intelligence Services (src/server/services/ · 18 files)       │
│ Decimal.js Financial Engine (31 formulas) · Control Tower · Copilot     │
│ Statistical Anomaly Detector · PDF 1.4 Binary Generator · UWSAE Engine  │
└───────────────┬─────────────────────────────────────────┬───────────────┘
                │ Local Runtime Source of Truth           │ Cloud DDL Parity
                ▼                                         ▼
┌───────────────────────────────┐         ┌───────────────────────────────┐
│ SQLite (node:sqlite WAL mode) │         │ Supabase PostgreSQL           │
│ 19 migrations · 214 tables      │         │ 42 migrations · 204 tables      │
│ 98 indexes · 6 triggers      │         │ 159 RLS policies (100% RLS)  │
└───────────────────────────────┘         └───────────────────────────────┘
```

## 2. Frontend Feature Modules (`src/features/` — 19 directories)
- `src/features/approval/`
- `src/features/audit-engine/`
- `src/features/cash-management/`
- `src/features/consolidation/`
- `src/features/control-tower/`
- `src/features/dashboard/`
- `src/features/data-input/`
- `src/features/enterprise-hub/`
- `src/features/governance/`
- `src/features/industries/`
- `src/features/macro-ai/`
- `src/features/module-audit/`
- `src/features/planning/`
- `src/features/reports/`
- `src/features/risk/`
- `src/features/system-readiness/`
- `src/features/treasury/`
- `src/features/visual-analytics/`
- `src/features/working-capital/`

Heavy dashboards, charts, `ModuleInventoryView`, `GlobalSearchModal`, and `FinancialControlTowerView` are code-split via `React.lazy` and `<Suspense>` to keep the main entry bundle below the PWA Workbox 5 MiB precache threshold.

## 3. Backend Domain Services (`src/server/services/` — 18 files)
- `src/server/services/aiAnalystService.ts`
- `src/server/services/arApInventoryService.ts`
- `src/server/services/backupDrService.ts`
- `src/server/services/budgetForecastService.ts`
- `src/server/services/cashCalendarLiquidityService.ts`
- `src/server/services/commoditySensitivityService.ts`
- `src/server/services/companyContextService.ts`
- `src/server/services/connectorAdapterService.ts`
- `src/server/services/controlTowerService.ts`
- `src/server/services/ledgerPostingHelper.ts`
- `src/server/services/macroFeedService.ts`
- `src/server/services/pdfReportGenerator.ts`
- `src/server/services/phase1EnterpriseService.ts`
- `src/server/services/phase3EnterpriseService.ts`
- `src/server/services/phase3Phase4IntegrationService.ts`
- `src/server/services/reportingExportService.ts`
- `src/server/services/scenarioIndustryService.ts`
- `src/server/services/treasuryPhase2Service.ts`

## 4. Architecture Decision Record (ADR-001): Database Topology
- **Status:** Accepted & Enforced
- **Context:** The preview/embedded server runs zero-dependency Node.js `node:sqlite` (`CTMS_DB_PATH`) for fast, deterministic execution, while cloud production deployments target Supabase PostgreSQL with Row-Level Security (RLS).
- **Decision:** Every schema evolution MUST ship paired migrations:
  1. SQLite runtime migration under `src/server/db/migrations/NNNN_*.sql` (currently `0001`–`0019`).
  2. Equivalent PostgreSQL migration under `supabase/migrations/NNNN_*.sql` (currently `0001`–`0042`) with `ENABLE ROW LEVEL SECURITY` and tenant-isolated `CREATE POLICY` statements using `public.current_user_tenant_ids()`.
- **Constraint:** **No unguarded bidirectional sync** is permitted between SQLite and PostgreSQL. Each deployed environment designates a single authoritative database engine to prevent split-brain financial ledger balances.

## 5. External Integrations & Honest Runtime Boundaries
| Integration | Runtime Behavior Without Credentials | Required Env Var(s) |
| --- | --- | --- |
| **Gemini AI Narrative** | Deterministic verified database summary fallback (`DETERMINISTIC_GROUNDED`) | `GEMINI_API_KEY` |
| **Supabase Cloud Auth/DB** | Local SQLite authoritative runtime (`node:sqlite`) | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` |
| **Distributed Rate Limit** | Process-local in-memory token bucket (`in-memory`) | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |
| **Email / SMTP Alerts** | In-app notification center records only | `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` |
| **Live Bank Feeds (API/H2H)** | File import (CSV/Excel/MT940-style manual/batch recon) — no fabricated live feeds | Bank partner credentials per production tenant |
