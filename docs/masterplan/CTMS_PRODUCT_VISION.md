# CTMS Enterprise — Product Vision & Positioning

- **Last Verified Against Repository:** 2026-12-08
- **Application Package:** `react-example` v`0.0.0`
- **Repository Snapshot:** 150 TypeScript files (121,039 LOC) · 304 REST endpoints · 19 SQLite migrations · 42 Supabase PostgreSQL RLS migrations

## 1. Executive Vision
**Corporate Treasury Management System (CTMS Enterprise)** is a multi-tenant, multi-entity, multi-currency enterprise treasury and cash-flow intelligence platform engineered for Indonesian corporate groups, holding companies, CFOs, Group Treasurers, Risk Officers, and Internal Auditors.

Its mandate is to eliminate fragmented spreadsheet treasury operations by uniting:
1. **Accurate Financial Calculations** — Arbitrary-precision `Decimal.js` accounting arithmetic across 31 registered, auditable financial formulas and Indonesian Rupiah formatting compliant with **EYD V** (`Rp1.500.000`, `-Rp1.250.000`, `Rp0`).
2. **Real-Time Operational Control Tower (Module 11)** — 10 live monitoring panels across cash, payments, collections, reconciliation, approvals, liquidity, exceptions, compliance, audit, and data quality backed by a strict **7-stage Exception Lifecycle** with **Segregation of Duties (SoD)** and append-only event history.
3. **Governed AI Treasury Copilot & Anomaly Detection (Module 10)** — Tenant-isolated question answering grounded strictly in verified operational database records (with optional live Gemini narrative commentary when `GEMINI_API_KEY` is provisioned) plus 6 explainable, non-accusatory statistical anomaly rules.
4. **Defense-in-Depth Enterprise Governance** — 15 enterprise RBAC roles, scoped entity access, maker-checker approvals, period close locks, delegation controls, and immutable audit logging.

## 2. Target Personas
| Persona | Primary Modules | Core Decisions Enabled |
| --- | --- | --- |
| **Super Admin / Group Admin** | Organization, Governance, Module Audit, Control Tower | Multi-tenant setup, entity hierarchy, RBAC assignment, emergency override audit |
| **Group CFO / Company CFO** | Executive Overview, Control Tower, Group Consolidation, Reports | Group liquidity allocation, debt covenant oversight, independent exception verification |
| **Group Treasurer / Treasury Officer** | Cash Position, Treasury Ops, FX & Hedging, Payments, Recon | Daily bank balances, intercompany sweeping, debt maturity planning, payment approvals |
| **Finance Manager / AR-AP Officer** | Working Capital, AR/AP Ledgers, Data Input Hub | Invoice aging, collection follow-up, vendor payment prioritization, cash posting |
| **FP&A Analyst** | Budget & Performance, 13-Week Forecast, Scenario & Stress Testing | Variance attribution, rolling cash forecasts, sensitivity and macro modeling |
| **Risk Officer** | Risk Management, Anomaly Detection, Debt Covenants, EWS | Early warning alerts, explainable anomaly triage, covenant headroom review |
| **Internal / External Auditor** | Audit Engine, Immutable Audit Logs, Exception History, Reports | Read-only verification of posted records, maker-checker compliance, export packs |

## 3. Non-Negotiable Product Principles
- **Zero Fabricated Figures:** Every KPI, chart, report, PDF table, and Copilot response is computed from persisted database rows. Demo environments are transparently tagged (`DEMO` / `Simulasi`).
- **Preserve Existing Architecture:** Master audit inventory remains anchored at **8 phases · 66 modules · 998 submodules**, complemented by the unified **52 Master Prompt modules · 193 groups · 1353 submodules**.
- **Human-in-the-Loop AI & Anomalies:** Statistical anomaly signals explicitly declare they are non-accusatory indicators for human review, not automated fraud determinations.
