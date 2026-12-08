# CTMS Enterprise — Operational Workflow Catalog

- **Last Verified Against Repository:** 2026-12-08

## 1. Unified 7-Stage Exception Lifecycle (Module 11)
```
DETECTED ──▶ CLASSIFIED ──▶ ASSIGNED ──▶ UNDER_REVIEW ──▶ RESOLVED ──▶ VERIFIED ──▶ CLOSED
                                ▲              │  ▲  ▲        │            │
                                └──────────────┘  │  └────────┘            │
                                (reassign)        └────────────────────────┘
                                                  (return for more evidence)
```
- **Enforcement:** Server-side `EXCEPTION_ALLOWED_TRANSITIONS` state machine in `src/server/services/controlTowerService.ts`.
- **Stage Rules:**
  - `ASSIGNED` requires a valid active `ownerUserId` belonging to the same tenant.
  - `RESOLVED` requires a non-empty `resolutionSummary`.
  - `VERIFIED` enforces **Segregation of Duties**: `resolved_by !== currentUserId` (HTTP `403 SOD_VIOLATION`). Only a Super Admin providing `sodOverrideReason` (≥10 chars) may execute an emergency override, permanently recorded in `financial_exception_events`.
  - `CLOSED` is terminal; no further transitions permitted.
- **Immutability:** Every transition inserts an immutable row into `financial_exception_events` protected by SQLite & PostgreSQL triggers.

## 2. Payment Maker-Checker Approval Workflow
1. Maker creates draft cash transaction / payment batch (`DRAFT` → `PENDING_APPROVAL`).
2. Multi-level threshold matrix evaluates entity approval limit (`approval_limit_decimal`) and active `approval_delegations`.
3. Independent Checker approves or rejects (maker self-approval blocked).
4. Approved items post to ledger and write before/after snapshots to `audit_logs`.

## 3. Transaction Reversal Workflow
- Posted financial records are never silently hard-deleted.
- Reversals generate a compensating entry linked to the original record ID with mandatory reason text, actor ID, and audit log record.

## 4. Fiscal Period Lock & Close Workflow
- Periods transition `OPEN → SOFT_CLOSE → HARD_LOCKED`.
- Backdated postings into locked periods are rejected at the API boundary unless formally reopened by authorized controller with audit justification.

## 5. Explainable Anomaly Detection → Exception Escalation
1. `GET /api/control-tower/anomalies` evaluates 6 rules (`DUPLICATE_TX_PATTERN`, `AMOUNT_OUTLIER_ZSCORE`, `WEEKEND_HIGH_VALUE`, `RECON_UNMATCHED_VARIANCE`, `DUPLICATE_VENDOR_INVOICE`, `MISSING_TX_REFERENCE`).
2. Each signal displays an explicit non-accusatory disclaimer and deterministic `signalMetric`.
3. Reviewer clicks **Eskalasi ke Exception** (`POST /api/control-tower/anomalies/escalate`), promoting the signal idempotently (by `fingerprint`) into `financial_exceptions` at stage `DETECTED`.

## 6. Cross-Module Data Flows (19 Cataloged Flows)
1. **Transaction Management → Cash Flow Management**: Posted cash_transactions -> Direct/Indirect cash flow aggregation
2. **Bank Account Management → Cash Position Management**: bank_accounts + balances -> cash_position_snapshots & total/available/restricted
3. **Cash Flow Management → Cash Flow Forecast**: Historical monthly/daily series -> 9-method forecast generator
4. **AR Management → Cash Inflow Forecast**: Open customer_invoices due dates -> expected collections in forecast & calendar
5. **AP Management → Cash Outflow Forecast**: Open vendor_invoices + payment_plans -> expected payments in forecast & calendar
6. **Debt Management → Debt Service Forecast**: loan_schedules principal + interest -> cash calendar & debt service outflow
7. **Budget Management → Budget vs Actual**: sync-actuals maps posted transactions to budget_versions & variance alerts
8. **Working Capital → Cash Flow Forecast**: DSO/DPO/DIO & CCC adjustments -> indirect working capital cash forecast
9. **Financial Ratios → Financial Intelligence**: 16 canonical ratios + COA mappings -> Executive Radar & Health Score
10. **Forecast Engine → Scenario Analysis**: Baseline forecast version -> deterministic Base/Optimistic/Pessimistic runs
11. **Scenario Engine → Stress Testing**: Baseline position & scenarios -> 12 single/combined shock simulations
12. **Macro Intelligence → Financial Sensitivity**: World Bank/ECB FX observations -> apply-macro-drivers & 4-domain estimator
13. **Industry Intelligence → Financial Impact Analysis**: 19 sector KPI templates -> exposure weights & industry sensitivity dashboard
14. **Commodity Exposure → Cost & Cash Flow Forecast**: Non-overlapping physical/contract/hedge layers -> cost & scenario shock
15. **AI Analyst → Financial Insights**: Grounded financial payload -> Zod-validated summary, variance & action items
16. **Early Warning → Notification System**: EWS threshold scans -> visual-bundle notifications & automation rules
17. **Approval Workflow → Transaction Governance**: Maker-checker multi-level rules + delegations -> transaction posting gate
18. **Entity Management → Consolidated Reporting**: companies + intercompany_relationships -> group elimination & FX translation
19. **Audit Trail → All Critical Modules**: recordAuditLog() + append-only SQLite/PostgreSQL mutation-blocking triggers
