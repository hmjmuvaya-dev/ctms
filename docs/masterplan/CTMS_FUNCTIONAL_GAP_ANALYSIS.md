# CTMS Enterprise — Functional Gap Analysis

- **Last Verified Against Repository:** 2026-12-08

## 1. Gap Classification Summary
| Master Prompt Area | Status | Evidence in Codebase | Remaining Production Work |
| --- | --- | --- | --- |
| Multi-tenant Org Hierarchy & Entity Scope | **IMPLEMENTED_AND_VERIFIED** | `coreRoutes.ts`, `resolveScopeCompanyIds`, 100% Supabase RLS | Connect cloud SSO/SAML if required |
| Cash Management & Multi-Bank Ledgers | **IMPLEMENTED_AND_VERIFIED** | `cash-management/`, `bank_accounts`, `cash_transactions` | Live H2H/Open Banking API feeds require bank contracts |
| Payment Processing & Maker-Checker | **IMPLEMENTED_AND_VERIFIED** | `phase1Routes.ts`, `phase2Routes.ts`, `approval/` | ISO 20022 pain.001 bank transmission channel |
| AR / AP & Working Capital | **IMPLEMENTED_AND_VERIFIED** | `working-capital/`, `customer_invoices`, `vendor_invoices` | Automated e-Faktur / ERP connector credentials |
| Bank Reconciliation | **IMPLEMENTED_AND_VERIFIED** | `bank_reconciliations`, `statement_lines`, matching engine | Scheduled SFTP MT940/CAMT.053 pull worker |
| Budgeting, 13-Week Forecast & Scenarios | **IMPLEMENTED_AND_VERIFIED** | `planning/`, `forecast_models`, `forecast_versions`, `scenario_runs` | Optional external ERP actuals streaming |
| Treasury, Debt, Loans & FX Risk | **IMPLEMENTED_AND_VERIFIED** | `treasury/`, `loans`, `debt_covenants`, `exchange_rates` | Real-time BI/Bloomberg FX rate API key |
| Group Consolidation & Intercompany | **IMPLEMENTED_AND_VERIFIED** | `consolidation/`, `enterpriseMasterRoutes.ts` | Minority interest / complex JV statutory pack extensions |
| Executive Reporting & PDF 1.4 Export | **IMPLEMENTED_AND_VERIFIED** | `reports/`, `pdfReportGenerator.ts`, 30 report previews | Scheduled SMTP distribution when `SMTP_*` is configured |
| **Module 10: AI Treasury Copilot & Anomalies** | **IMPLEMENTED_AND_VERIFIED** | `controlTowerService.ts`, `controlTowerRoutes.ts`, `FinancialControlTowerView.tsx`, `ai_copilot_queries` | Supply `GEMINI_API_KEY` for optional live LLM narrative layer |
| **Module 11: Financial Control Tower & 7-Stage Exceptions** | **IMPLEMENTED_AND_VERIFIED** | `0019_control_tower_exceptions.sql`, `0042_control_tower_exceptions.sql`, 10 panels + 7-stage lifecycle + SoD | External webhook/Slack escalation routing |
| Distributed Rate Limiting & Cloud DB | **PARTIALLY_IMPLEMENTED** | `rateLimiterMode` supports Redis REST + in-memory fallback; 42 PG migrations ready | Provision `UPSTASH_REDIS_REST_*` and apply `supabase/migrations/` in cloud |
| Live Bank / ERP / Tax Integrations | **PARTIALLY_IMPLEMENTED** | Structured import endpoints, schemas, and integration registry tables exist | Requires live customer API credentials & sandbox testing |
| Automated Notification Email Delivery | **PARTIALLY_IMPLEMENTED** | In-app notifications persisted in SQLite/PG | Configure `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` |

## 2. Explicit Scope Boundaries (Honesty Clause)
- No live real-time bank balance push is claimed in the preview runtime; bank balances reflect posted ledger movements and imported statement lines.
- AI Copilot operates deterministically over verified SQLite tables when `GEMINI_API_KEY` is absent, and never invents numeric values.
