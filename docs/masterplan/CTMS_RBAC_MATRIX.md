# CTMS Enterprise — Role-Based Access Control (RBAC) Matrix

- **Last Verified Against Repository:** 2026-12-08
- **Source of Truth:** `src/config/rbac.ts`
- **Total Enterprise Roles:** 15
- **Total Permission Modules:** 18

## 1. Action Legend
- `V` = `view` · `C` = `create` · `U` = `update` · `D` = `delete` · `A` = `approve` · `R` = `run` · `E` = `export` · `L` = `lock` · `—` = no access

## 2. Permission Matrix (15 Roles × 18 Modules)
| Role Code | Label | ai_analyst | analysis | ap | approval | ar | budget | cash | consolidation | forecast | governance | macro | organization | planning | reporting | risk | scenarios | treasury | working_capital |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `SUPER_ADMIN` | Super Admin | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A | V,C,U,D,S,A,R,P,R,E,R,L,U,A |
| `GROUP_ADMIN` | Group Admin | V,C,U | V,E | V,E | V,C | V,E | V,E | V,E | V | V,E | V,C,U,A | V,C,U | V,C,U,D,A | V,E | V,E | V | V,E | V,E | V,E |
| `GROUP_CFO` | Group CFO | V,C,U,E | V,R,E | V,C,U,S,A,R,E | V,C,S,A,R,E | V,C,U,S,A,E | V,C,U,S,A,R,P,L,E | V,C,U,S,A,R,E,R | V,C,U,R,A,P,R,E | V,C,U,S,A,P,L,E | V,A,R,L,U | V,C,U,E | V,C,U | V,C,U,S,A,R,P,E,L | V,E | V,C,U,A,E | V,C,U,R,A,E | V,C,U,S,A,R,R,E | V,C,U,E |
| `COMPANY_CFO` | Company CFO | V,C,U,E | V,R,E | V,C,U,S,A,R,E | V,C,S,A,R,E | V,C,U,S,A,E | V,C,U,S,A,R,P,L,E | V,C,U,S,A,R,E,R | V | V,C,U,S,A,P,L,E | V,A,R,L | V,C,U,E | V,U | V,C,U,S,A,R,P,E,L | V,E | V,C,U,A,E | V,C,U,R,A,E | V,C,U,S,A,R,R,E | V,C,U,E |
| `FINANCE_DIRECTOR` | Finance Director | V,C,U | V,R,E | V,A,R,E | V,C,S,A,R | V,A,E | V,C,U,A,R,P,E | V,C,U,S,A,R,E,R | V,C,R,R | V,C,U,A,P,E | V,A,R | V,C,U,E | V | V,C,U,A,R,P,E | V,E | V,C,U,A | V,C,U,R,A,E | V,C,U,A,R,E | V,C,U,E |
| `TREASURY_MANAGER` | Treasury Manager | V,C,U | V,R,E | V,S | V,C,S | V | V | V,C,U,S,R,E | V | V,C,U,S,E | V | V,C,U,E | V | V,C,U,E | V,E | V,C,U,E | V,C,U,R,E | V,C,U,S,R,E | V,E |
| `FINANCE_MANAGER` | Finance Manager | V,C,U | V,R,E | V,C,U,S,E | V,C,S | V,C,U,S,E | V,C,U,S,E | V,C,U,S,R,E | V | V,C,U,S,E | V | V | V | V,C,U,S,E | V,E | V,C,U | V,C,U,R | V,C,U,S,R | V,C,U,E |
| `FINANCIAL_CONTROLLER` | Financial Controller | V,C,U | V,R,E | V,R,A,E | V,C,S,A,R | V,R,A,E | V,A,P,L,E | V,R,A,E | V,C,U,R,R,A,E | V,A,P,E | V,A,R,L,R | V | V | V,U,R,L,E | V,E | V,U | V,E | V,R,A,E | V,R,E |
| `ACCOUNTANT` | Accountant | V | V | V,C,U | V,C,S | V,C,U | V,C,U | V,C,U,S,R | V | V | V | V | V | V,C,U | V,E | V | V | V,R | V,C,U |
| `AP_OFFICER` | AP Officer | — | — | V,C,U,S,E | V,C,S | — | — | V,C,S | — | — | — | — | V | — | V | — | — | — | V |
| `AR_OFFICER` | AR Officer | — | — | — | V,C,S | V,C,U,S,E | — | V,C,S | — | — | — | — | V | — | V | — | — | — | V |
| `BUDGET_ANALYST` | Budget Analyst | V,C,U | V,R,E | — | V,C,S | — | V,C,U,S,E | V | — | V,C,U,S,E | — | — | V | V,C,U,S,E | V,E | — | V,C,U,R,E | — | — |
| `RISK_MANAGER` | Risk Manager | V,C,U,E | V,R,E | — | V,C,S | — | V | V,E | V | V | V | V,C,U,E | V | V | V,E | V,C,U,R,E | V,C,U,R,E | V,E | V |
| `AUDITOR` | Auditor | V | V,E | V,E | V,E | V,E | V,E | V,E | V,E | V,E | V,E | V,E | V | V,E | V,E | V,E | V,E | V,E | V,E |
| `EXECUTIVE_VIEWER` | Executive Viewer | V | V | — | V | — | V | V | V | V | — | V | V | V | V,E | V | V | V | V |

## 3. Control Tower & AI Copilot Endpoint Permissions
| Capability | Required Module Permission | Additional Guard |
| --- | --- | --- |
| View 10-Panel Overview, Exceptions, Events, Anomalies, Copilot | `analysis:view` | Tenant + entity scope |
| Create Manual Exception, Auto-Scan, Escalate Anomaly | `risk:create` | Tenant + entity scope |
| Transition Exception Status (7 Stages) | `risk:update` | Strict state machine + SoD on `VERIFIED` |
