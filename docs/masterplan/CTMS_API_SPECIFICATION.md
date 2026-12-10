# CTMS Enterprise — REST API Specification

- **Last Verified Against Repository:** 2026-12-08
- **Total Route Modules:** 11
- **Total REST Endpoints:** 304
- **Error Envelope:** `{ "code": "ERROR_CODE", "error": "Pesan jelas Bahasa Indonesia", "details"?: ... }`
- **Correlation Header:** `X-Correlation-Id` propagated on every request/response.

## 1. Standard Conventions
- **Authentication:** In-memory session token passed via `Authorization: Bearer <token>` header (never persisted in `localStorage` or `sessionStorage`).
- **Tenant & Entity Scoping:** Protected routes enforce `resolveScopeCompanyIds(db, req, res, module, action)` validating both tenant membership and entity-level RBAC permission.
- **Validation:** Request bodies validated via `zod` schemas before any database query.
- **CORS:** Strict allowlist + same-origin proxy host matching; wildcard `*` is never returned on authenticated endpoints.

## 2. Endpoint Summary by Module
| Route File | Endpoints |
| --- | ---: |
| `controlTowerRoutes.ts` | 10 |
| `coreRoutes.ts` | 38 |
| `dashboardVisualRoutes.ts` | 4 |
| `dataInputRoutes.ts` | 6 |
| `enterpriseMasterRoutes.ts` | 23 |
| `moduleAuditRoutes.ts` | 24 |
| `phase1Routes.ts` | 58 |
| `phase2Routes.ts` | 68 |
| `phase3Routes.ts` | 44 |
| `planningAndAiRoutes.ts` | 19 |
| `uwsaeRoutes.ts` | 10 |
| **Total** | **304** |

## 3. Complete Endpoint Catalog
### `src/server/routes/controlTowerRoutes.ts` (10 endpoints)
| Method | Path | Auth | Line |
| --- | --- | --- | ---: |
| `GET` | `/api/control-tower/overview` | Bearer (`requireAuth`) | L49 |
| `GET` | `/api/control-tower/exceptions` | Bearer (`requireAuth`) | L62 |
| `POST` | `/api/control-tower/exceptions` | Bearer (`requireAuth`) | L118 |
| `GET` | `/api/control-tower/exceptions/:id/events` | Bearer (`requireAuth`) | L181 |
| `POST` | `/api/control-tower/exceptions/:id/transition` | Bearer (`requireAuth`) | L208 |
| `POST` | `/api/control-tower/scan` | Bearer (`requireAuth`) | L388 |
| `GET` | `/api/control-tower/anomalies` | Bearer (`requireAuth`) | L414 |
| `POST` | `/api/control-tower/anomalies/escalate` | Bearer (`requireAuth`) | L428 |
| `POST` | `/api/control-tower/copilot/query` | Bearer (`requireAuth`) | L479 |
| `GET` | `/api/control-tower/copilot/history` | Bearer (`requireAuth`) | L525 |

### `src/server/routes/coreRoutes.ts` (38 endpoints)
| Method | Path | Auth | Line |
| --- | --- | --- | ---: |
| `GET` | `/api/health` | Public / Auth Entry | L120 |
| `GET` | `/api/ready` | Public / Auth Entry | L124 |
| `GET` | `/api/auth/status` | Public / Auth Entry | L176 |
| `POST` | `/api/auth/auto-enter` | Public / Auth Entry | L189 |
| `GET` | `/api/auth/pin-users` | Public / Auth Entry | L330 |
| `POST` | `/api/auth/bootstrap-admin` | Public / Auth Entry | L357 |
| `POST` | `/api/auth/pin-login` | Public / Auth Entry | L511 |
| `POST` | `/api/auth/login` | Public / Auth Entry | L566 |
| `POST` | `/api/auth/logout` | Bearer (`requireAuth`) | L599 |
| `GET` | `/api/auth/me` | Bearer (`requireAuth`) | L605 |
| `GET` | `/api/org/context` | Bearer (`requireAuth`) | L610 |
| `POST` | `/api/org/companies` | Bearer (`requireAuth`) | L689 |
| `GET` | `/api/org/exchange-rates` | Bearer (`requireAuth`) | L763 |
| `POST` | `/api/org/exchange-rates` | Bearer (`requireAuth`) | L777 |
| `POST` | `/api/org/fiscal-periods/:id/toggle-lock` | Bearer (`requireAuth`) | L817 |
| `GET` | `/api/analytics/overview` | Bearer (`requireAuth`) | L856 |
| `GET` | `/api/cash/accounts` | Bearer (`requireAuth`) | L877 |
| `POST` | `/api/cash/accounts` | Bearer (`requireAuth`) | L887 |
| `GET` | `/api/cash/transactions` | Bearer (`requireAuth`) | L964 |
| `POST` | `/api/cash/transactions` | Bearer (`requireAuth`) | L970 |
| `POST` | `/api/cash/transactions/:id/decision` | Bearer (`requireAuth`) | L1125 |
| `GET` | `/api/treasury/instruments` | Bearer (`requireAuth`) | L1236 |
| `POST` | `/api/treasury/instruments` | Bearer (`requireAuth`) | L1242 |
| `GET` | `/api/working-capital/items` | Bearer (`requireAuth`) | L1307 |
| `POST` | `/api/working-capital/items` | Bearer (`requireAuth`) | L1313 |
| `GET` | `/api/planning/budgets` | Bearer (`requireAuth`) | L1377 |
| `POST` | `/api/planning/budgets` | Bearer (`requireAuth`) | L1383 |
| `POST` | `/api/planning/statement-inputs` | Bearer (`requireAuth`) | L1427 |
| `GET` | `/api/governance/users` | Bearer (`requireAuth`) | L1546 |
| `POST` | `/api/governance/users` | Bearer (`requireAuth`) | L1572 |
| `GET` | `/api/governance/audit-logs` | Bearer (`requireAuth`) | L1669 |
| `POST` | `/api/governance/seed-demo` | Bearer (`requireAuth`) | L1685 |
| `POST` | `/api/demo/seed-full-simulation` | Bearer (`requireAuth`) | L1701 |
| `GET` | `/api/governance/backups/overview` | Bearer (`requireAuth`) | L1717 |
| `POST` | `/api/governance/backups` | Bearer (`requireAuth`) | L1730 |
| `POST` | `/api/governance/backups/:id/verify-restore` | Bearer (`requireAuth`) | L1774 |
| `GET` | `/api/governance/backups/:id/download` | Bearer (`requireAuth`) | L1815 |
| `PUT` | `/api/governance/backups/policy` | Bearer (`requireAuth`) | L1848 |

### `src/server/routes/dashboardVisualRoutes.ts` (4 endpoints)
| Method | Path | Auth | Line |
| --- | --- | --- | ---: |
| `GET` | `/api/dashboard/preferences` | Bearer (`requireAuth`) | L47 |
| `PUT` | `/api/dashboard/preferences` | Bearer (`requireAuth`) | L101 |
| `DELETE` | `/api/dashboard/preferences/:id` | Bearer (`requireAuth`) | L231 |
| `GET` | `/api/dashboard/visual-bundle` | Bearer (`requireAuth`) | L249 |

### `src/server/routes/dataInputRoutes.ts` (6 endpoints)
| Method | Path | Auth | Line |
| --- | --- | --- | ---: |
| `GET` | `/api/data-input/summary` | Public / Auth Entry | L384 |
| `GET` | `/api/data-input/records/:domain` | Public / Auth Entry | L579 |
| `GET` | `/api/data-input/template/:domain` | Public / Auth Entry | L805 |
| `POST` | `/api/data-input/branches` | Public / Auth Entry | L853 |
| `POST` | `/api/data-input/departments` | Public / Auth Entry | L912 |
| `POST` | `/api/data-input/batch` | Public / Auth Entry | L983 |

### `src/server/routes/enterpriseMasterRoutes.ts` (23 endpoints)
| Method | Path | Auth | Line |
| --- | --- | --- | ---: |
| `GET` | `/api/enterprise/scheduled-reports` | Bearer (`requireAuth`) | L107 |
| `POST` | `/api/enterprise/scheduled-reports` | Bearer (`requireAuth`) | L148 |
| `PATCH` | `/api/enterprise/scheduled-reports/:id` | Bearer (`requireAuth`) | L213 |
| `POST` | `/api/enterprise/scheduled-reports/:id/run` | Bearer (`requireAuth`) | L266 |
| `DELETE` | `/api/enterprise/scheduled-reports/:id` | Bearer (`requireAuth`) | L359 |
| `GET` | `/api/enterprise/intercompany-matrix` | Bearer (`requireAuth`) | L386 |
| `POST` | `/api/enterprise/intercompany-matrix` | Bearer (`requireAuth`) | L413 |
| `DELETE` | `/api/enterprise/intercompany-matrix/:id` | Bearer (`requireAuth`) | L495 |
| `GET` | `/api/enterprise/documents` | Bearer (`requireAuth`) | L522 |
| `POST` | `/api/enterprise/documents` | Bearer (`requireAuth`) | L568 |
| `PATCH` | `/api/enterprise/documents/:id/status` | Bearer (`requireAuth`) | L642 |
| `GET` | `/api/enterprise/automation-rules` | Bearer (`requireAuth`) | L675 |
| `POST` | `/api/enterprise/automation-rules` | Bearer (`requireAuth`) | L684 |
| `PATCH` | `/api/enterprise/automation-rules/:id` | Bearer (`requireAuth`) | L755 |
| `POST` | `/api/enterprise/automation-rules/:id/test` | Bearer (`requireAuth`) | L773 |
| `DELETE` | `/api/enterprise/automation-rules/:id` | Bearer (`requireAuth`) | L819 |
| `GET` | `/api/enterprise/approval-delegations` | Bearer (`requireAuth`) | L835 |
| `POST` | `/api/enterprise/approval-delegations` | Bearer (`requireAuth`) | L868 |
| `PATCH` | `/api/enterprise/approval-delegations/:id` | Bearer (`requireAuth`) | L941 |
| `GET` | `/api/enterprise/global-search` | Bearer (`requireAuth`) | L962 |
| `GET` | `/api/enterprise/preferences` | Bearer (`requireAuth`) | L1109 |
| `PUT` | `/api/enterprise/preferences` | Bearer (`requireAuth`) | L1174 |
| `GET` | `/api/dashboard/extended-visuals` | Bearer (`requireAuth`) | L1282 |

### `src/server/routes/moduleAuditRoutes.ts` (24 endpoints)
| Method | Path | Auth | Line |
| --- | --- | --- | ---: |
| `GET` | `/api/module-audit/overview` | Public / Auth Entry | L374 |
| `GET` | `/api/module-audit/checklist` | Public / Auth Entry | L382 |
| `GET` | `/api/module-audit/modules/:moduleId/submodules` | Public / Auth Entry | L600 |
| `GET` | `/api/module-audit/items/:type/:id` | Public / Auth Entry | L628 |
| `PATCH` | `/api/module-audit/items/:type/:id` | Public / Auth Entry | L714 |
| `POST` | `/api/module-audit/checklist/bulk-update` | Public / Auth Entry | L823 |
| `POST` | `/api/module-audit/items/:type/:id/evidence` | Public / Auth Entry | L890 |
| `POST` | `/api/module-audit/run-full-audit` | Public / Auth Entry | L965 |
| `GET` | `/api/module-audit/runs/:runId/status` | Public / Auth Entry | L998 |
| `GET` | `/api/module-audit/financial-audit` | Public / Auth Entry | L1009 |
| `POST` | `/api/module-audit/financial-audit/run` | Public / Auth Entry | L1054 |
| `GET` | `/api/module-audit/integration-audit` | Public / Auth Entry | L1081 |
| `GET` | `/api/module-audit/database-audit` | Public / Auth Entry | L1118 |
| `GET` | `/api/module-audit/security-audit` | Public / Auth Entry | L1126 |
| `GET` | `/api/module-audit/testing` | Public / Auth Entry | L1134 |
| `GET` | `/api/module-audit/history` | Public / Auth Entry | L1179 |
| `GET` | `/api/module-audit/findings` | Public / Auth Entry | L1195 |
| `POST` | `/api/module-audit/findings` | Public / Auth Entry | L1225 |
| `PATCH` | `/api/module-audit/findings/:id` | Public / Auth Entry | L1288 |
| `POST` | `/api/module-audit/findings/:id/action` | Public / Auth Entry | L1365 |
| `GET` | `/api/module-audit/reports/export` | Public / Auth Entry | L1459 |
| `GET` | `/api/module-audit/config` | Public / Auth Entry | L1485 |
| `PUT` | `/api/module-audit/config` | Public / Auth Entry | L1516 |
| `POST` | `/api/module-audit/catalog/import` | Public / Auth Entry | L1567 |

### `src/server/routes/phase1Routes.ts` (58 endpoints)
| Method | Path | Auth | Line |
| --- | --- | --- | ---: |
| `GET` | `/api/auth/profile` | Bearer (`requireAuth`) | L128 |
| `PATCH` | `/api/auth/profile` | Bearer (`requireAuth`) | L132 |
| `POST` | `/api/auth/change-password` | Bearer (`requireAuth`) | L155 |
| `POST` | `/api/auth/change-pin` | Bearer (`requireAuth`) | L193 |
| `POST` | `/api/governance/users/:id/reset-pin` | Bearer (`requireAuth`) | L232 |
| `POST` | `/api/auth/forgot-password` | Public / Auth Entry | L270 |
| `POST` | `/api/auth/reset-password` | Public / Auth Entry | L325 |
| `PATCH` | `/api/governance/users/:id/status` | Bearer (`requireAuth`) | L389 |
| `POST` | `/api/governance/users/:id/toggle-active` | Bearer (`requireAuth`) | L443 |
| `GET` | `/api/governance/rbac` | Bearer (`requireAuth`) | L490 |
| `PUT` | `/api/governance/rbac/permission` | Bearer (`requireAuth`) | L516 |
| `PATCH` | `/api/governance/memberships/:id` | Bearer (`requireAuth`) | L574 |
| `GET` | `/api/org/structure` | Bearer (`requireAuth`) | L634 |
| `POST` | `/api/org/branches` | Bearer (`requireAuth`) | L661 |
| `POST` | `/api/org/departments` | Bearer (`requireAuth`) | L704 |
| `POST` | `/api/org/fiscal-periods` | Bearer (`requireAuth`) | L744 |
| `PATCH` | `/api/org/tenant` | Bearer (`requireAuth`) | L787 |
| `POST` | `/api/org/corporate-groups` | Bearer (`requireAuth`) | L838 |
| `PATCH` | `/api/org/corporate-groups/:id` | Bearer (`requireAuth`) | L879 |
| `PATCH` | `/api/org/companies/:id` | Bearer (`requireAuth`) | L920 |
| `PATCH` | `/api/org/branches/:id` | Bearer (`requireAuth`) | L973 |
| `POST` | `/api/org/business-units` | Bearer (`requireAuth`) | L1003 |
| `PATCH` | `/api/org/business-units/:id` | Bearer (`requireAuth`) | L1035 |
| `POST` | `/api/org/cost-centers` | Bearer (`requireAuth`) | L1063 |
| `PATCH` | `/api/org/cost-centers/:id` | Bearer (`requireAuth`) | L1092 |
| `POST` | `/api/org/profit-centers` | Bearer (`requireAuth`) | L1120 |
| `GET` | `/api/master-data/reference` | Bearer (`requireAuth`) | L1150 |
| `POST` | `/api/master-data/banks` | Bearer (`requireAuth`) | L1160 |
| `PATCH` | `/api/master-data/banks/:id/status` | Bearer (`requireAuth`) | L1193 |
| `PATCH` | `/api/master-data/currencies/:code/status` | Bearer (`requireAuth`) | L1212 |
| `GET` | `/api/master-data/payment-methods` | Bearer (`requireAuth`) | L1231 |
| `PATCH` | `/api/master-data/payment-methods/:id/status` | Bearer (`requireAuth`) | L1235 |
| `POST` | `/api/master-data/transaction-categories` | Bearer (`requireAuth`) | L1254 |
| `PATCH` | `/api/master-data/transaction-categories/:id/status` | Bearer (`requireAuth`) | L1284 |
| `GET` | `/api/master-data/coa` | Bearer (`requireAuth`) | L1304 |
| `POST` | `/api/master-data/coa` | Bearer (`requireAuth`) | L1342 |
| `PATCH` | `/api/master-data/coa/:id` | Bearer (`requireAuth`) | L1400 |
| `PATCH` | `/api/master-data/coa/:id/status` | Bearer (`requireAuth`) | L1458 |
| `GET` | `/api/master-data/counterparties` | Bearer (`requireAuth`) | L1503 |
| `POST` | `/api/master-data/counterparties` | Bearer (`requireAuth`) | L1512 |
| `PATCH` | `/api/master-data/counterparties/:id/status` | Bearer (`requireAuth`) | L1543 |
| `PATCH` | `/api/cash/accounts/:id` | Bearer (`requireAuth`) | L1564 |
| `PATCH` | `/api/cash/accounts/:id/status` | Bearer (`requireAuth`) | L1627 |
| `DELETE` | `/api/cash/accounts/:id` | Bearer (`requireAuth`) | L1659 |
| `PATCH` | `/api/cash/transactions/:id` | Bearer (`requireAuth`) | L1689 |
| `GET` | `/api/cash/transfers` | Bearer (`requireAuth`) | L1805 |
| `POST` | `/api/cash/transfers` | Bearer (`requireAuth`) | L1837 |
| `GET` | `/api/cash/transactions/:id/attachments` | Bearer (`requireAuth`) | L2057 |
| `POST` | `/api/cash/transactions/:id/attachments` | Bearer (`requireAuth`) | L2090 |
| `GET` | `/api/cash/attachments/:attId/download` | Bearer (`requireAuth`) | L2178 |
| `POST` | `/api/cash/transactions/:id/submit` | Bearer (`requireAuth`) | L2209 |
| `POST` | `/api/cash/transactions/:id/cancel` | Bearer (`requireAuth`) | L2256 |
| `POST` | `/api/cash/transactions/:id/reverse` | Bearer (`requireAuth`) | L2298 |
| `GET` | `/api/cash/position` | Bearer (`requireAuth`) | L2392 |
| `GET` | `/api/cash/position/snapshots` | Bearer (`requireAuth`) | L2410 |
| `POST` | `/api/cash/position/snapshots/refresh` | Bearer (`requireAuth`) | L2429 |
| `GET` | `/api/cash/cash-flow-report` | Bearer (`requireAuth`) | L2462 |
| `GET` | `/api/governance/audit-logs/search` | Bearer (`requireAuth`) | L2499 |

### `src/server/routes/phase2Routes.ts` (68 endpoints)
| Method | Path | Auth | Line |
| --- | --- | --- | ---: |
| `GET` | `/api/phase2/treasury/overview` | Bearer (`requireAuth`) | L134 |
| `PATCH` | `/api/phase2/treasury/bank-accounts/:id` | Bearer (`requireAuth`) | L140 |
| `POST` | `/api/phase2/treasury/statements/import` | Bearer (`requireAuth`) | L195 |
| `POST` | `/api/phase2/treasury/reconciliations` | Bearer (`requireAuth`) | L263 |
| `POST` | `/api/phase2/treasury/reconciliations/:id/match` | Bearer (`requireAuth`) | L305 |
| `POST` | `/api/phase2/treasury/reconciliations/:id/reverse-match` | Bearer (`requireAuth`) | L375 |
| `POST` | `/api/phase2/treasury/reconciliations/:id/approve` | Bearer (`requireAuth`) | L414 |
| `POST` | `/api/phase2/treasury/reconciliations/:id/reopen` | Bearer (`requireAuth`) | L479 |
| `POST` | `/api/phase2/treasury/reconciliation-exceptions` | Bearer (`requireAuth`) | L514 |
| `PATCH` | `/api/phase2/treasury/reconciliation-exceptions/:id` | Bearer (`requireAuth`) | L543 |
| `POST` | `/api/phase2/treasury/deposits` | Bearer (`requireAuth`) | L568 |
| `POST` | `/api/phase2/treasury/deposits/:id/settle` | Bearer (`requireAuth`) | L620 |
| `POST` | `/api/phase2/treasury/credit-facilities` | Bearer (`requireAuth`) | L663 |
| `POST` | `/api/phase2/treasury/loans` | Bearer (`requireAuth`) | L712 |
| `POST` | `/api/phase2/treasury/loans/:id/drawdown` | Bearer (`requireAuth`) | L767 |
| `POST` | `/api/phase2/treasury/loans/:id/rate-reset` | Bearer (`requireAuth`) | L811 |
| `POST` | `/api/phase2/treasury/loans/:id/repayment` | Bearer (`requireAuth`) | L855 |
| `POST` | `/api/phase2/treasury/fx-exposures` | Bearer (`requireAuth`) | L901 |
| `GET` | `/api/phase2/wc/overview` | Bearer (`requireAuth`) | L928 |
| `POST` | `/api/phase2/wc/customers` | Bearer (`requireAuth`) | L935 |
| `POST` | `/api/phase2/wc/ar-invoices` | Bearer (`requireAuth`) | L969 |
| `POST` | `/api/phase2/wc/ar-receipts` | Bearer (`requireAuth`) | L1003 |
| `POST` | `/api/phase2/wc/ar-receipts/:id/allocate` | Bearer (`requireAuth`) | L1047 |
| `POST` | `/api/phase2/wc/ar-receipts/:id/reverse` | Bearer (`requireAuth`) | L1078 |
| `POST` | `/api/phase2/wc/ar-credit-notes` | Bearer (`requireAuth`) | L1117 |
| `POST` | `/api/phase2/wc/vendors` | Bearer (`requireAuth`) | L1147 |
| `POST` | `/api/phase2/wc/ap-invoices` | Bearer (`requireAuth`) | L1178 |
| `POST` | `/api/phase2/wc/ap-payments` | Bearer (`requireAuth`) | L1217 |
| `POST` | `/api/phase2/wc/ap-payments/:id/reverse` | Bearer (`requireAuth`) | L1261 |
| `POST` | `/api/phase2/wc/ap-credit-notes` | Bearer (`requireAuth`) | L1300 |
| `POST` | `/api/phase2/wc/payment-plans` | Bearer (`requireAuth`) | L1330 |
| `POST` | `/api/phase2/wc/payment-plans/:id/transition` | Bearer (`requireAuth`) | L1359 |
| `POST` | `/api/phase2/wc/payment-simulate` | Bearer (`requireAuth`) | L1383 |
| `POST` | `/api/phase2/wc/inventory/items` | Bearer (`requireAuth`) | L1403 |
| `POST` | `/api/phase2/wc/inventory/movements` | Bearer (`requireAuth`) | L1438 |
| `POST` | `/api/phase2/wc/requirement-simulate` | Bearer (`requireAuth`) | L1469 |
| `GET` | `/api/phase2/budgeting/overview` | Bearer (`requireAuth`) | L1495 |
| `POST` | `/api/phase2/budgeting/versions` | Bearer (`requireAuth`) | L1501 |
| `POST` | `/api/phase2/budgeting/versions/:id/transition` | Bearer (`requireAuth`) | L1550 |
| `PUT` | `/api/phase2/budgeting/versions/:id` | Bearer (`requireAuth`) | L1601 |
| `POST` | `/api/phase2/budgeting/allocations` | Bearer (`requireAuth`) | L1664 |
| `POST` | `/api/phase2/budgeting/versions/:id/sync-actuals` | Bearer (`requireAuth`) | L1694 |
| `POST` | `/api/phase2/budgeting/capex` | Bearer (`requireAuth`) | L1723 |
| `POST` | `/api/phase2/budgeting/opex` | Bearer (`requireAuth`) | L1751 |
| `POST` | `/api/phase2/budgeting/revenue` | Bearer (`requireAuth`) | L1777 |
| `POST` | `/api/phase2/forecasting/generate` | Bearer (`requireAuth`) | L1804 |
| `POST` | `/api/phase2/forecasting/versions/:id/transition` | Bearer (`requireAuth`) | L1881 |
| `POST` | `/api/phase2/forecasting/versions/:id/compare-actual` | Bearer (`requireAuth`) | L1926 |
| `GET` | `/api/phase2/cash-calendar/overview` | Bearer (`requireAuth`) | L1944 |
| `POST` | `/api/phase2/cash-calendar/events` | Bearer (`requireAuth`) | L1964 |
| `POST` | `/api/phase2/cash-calendar/events/:id/transition` | Bearer (`requireAuth`) | L2017 |
| `POST` | `/api/phase2/cash-calendar/recurring` | Bearer (`requireAuth`) | L2048 |
| `PATCH` | `/api/phase2/cash-calendar/reminders/:id` | Bearer (`requireAuth`) | L2093 |
| `GET` | `/api/phase2/liquidity/overview` | Bearer (`requireAuth`) | L2120 |
| `POST` | `/api/phase2/liquidity/min-rules` | Bearer (`requireAuth`) | L2136 |
| `PATCH` | `/api/phase2/liquidity/min-rules/:id` | Bearer (`requireAuth`) | L2166 |
| `POST` | `/api/phase2/liquidity/snapshots` | Bearer (`requireAuth`) | L2197 |
| `PATCH` | `/api/phase2/liquidity/alerts/:id` | Bearer (`requireAuth`) | L2230 |
| `POST` | `/api/phase2/liquidity/pooling-rules` | Bearer (`requireAuth`) | L2257 |
| `POST` | `/api/phase2/liquidity/pooling-rules/:id/execute` | Bearer (`requireAuth`) | L2291 |
| `POST` | `/api/phase2/scenarios/execute` | Bearer (`requireAuth`) | L2326 |
| `POST` | `/api/phase2/scenarios/sensitivity` | Bearer (`requireAuth`) | L2374 |
| `GET` | `/api/phase2/industries/company` | Bearer (`requireAuth`) | L2407 |
| `POST` | `/api/phase2/industries/company/drivers` | Bearer (`requireAuth`) | L2415 |
| `PUT` | `/api/phase2/industries/company/profile` | Bearer (`requireAuth`) | L2446 |
| `GET` | `/api/phase2/reports/definitions` | Bearer (`requireAuth`) | L2505 |
| `GET` | `/api/phase2/reports/generate` | Bearer (`requireAuth`) | L2509 |
| `GET` | `/api/phase2/reports/export` | Bearer (`requireAuth`) | L2535 |

### `src/server/routes/phase3Routes.ts` (44 endpoints)
| Method | Path | Auth | Line |
| --- | --- | --- | ---: |
| `GET` | `/api/phase3/risk/overview` | Bearer (`requireAuth`) | L72 |
| `POST` | `/api/phase3/risk/covenants` | Bearer (`requireAuth`) | L79 |
| `POST` | `/api/phase3/risk/register` | Bearer (`requireAuth`) | L117 |
| `PATCH` | `/api/phase3/risk/register/:id/status` | Bearer (`requireAuth`) | L163 |
| `GET` | `/api/phase3/ews/overview` | Bearer (`requireAuth`) | L199 |
| `POST` | `/api/phase3/ews/scan` | Bearer (`requireAuth`) | L212 |
| `PATCH` | `/api/phase3/ews/rules/:id` | Bearer (`requireAuth`) | L237 |
| `PATCH` | `/api/phase3/ews/alerts/:id` | Bearer (`requireAuth`) | L266 |
| `GET` | `/api/phase3/approvals` | Bearer (`requireAuth`) | L312 |
| `POST` | `/api/phase3/approvals` | Bearer (`requireAuth`) | L339 |
| `POST` | `/api/phase3/approvals/:id/transition` | Bearer (`requireAuth`) | L396 |
| `GET` | `/api/phase3/consolidation/overview` | Bearer (`requireAuth`) | L461 |
| `PUT` | `/api/phase3/consolidation/policies` | Bearer (`requireAuth`) | L484 |
| `POST` | `/api/phase3/consolidation/intercompany` | Bearer (`requireAuth`) | L508 |
| `POST` | `/api/phase3/consolidation/runs` | Bearer (`requireAuth`) | L550 |
| `POST` | `/api/phase3/consolidation/runs/:id/transition` | Bearer (`requireAuth`) | L583 |
| `GET` | `/api/phase3/reports/filters` | Bearer (`requireAuth`) | L617 |
| `POST` | `/api/phase3/reports/filters` | Bearer (`requireAuth`) | L626 |
| `GET` | `/api/phase3/import/jobs` | Bearer (`requireAuth`) | L645 |
| `POST` | `/api/phase3/import/execute` | Bearer (`requireAuth`) | L654 |
| `GET` | `/api/phase3/connectors` | Bearer (`requireAuth`) | L703 |
| `GET` | `/api/phase3/connectors/logs` | Bearer (`requireAuth`) | L711 |
| `POST` | `/api/phase3/connectors/:id/configure` | Bearer (`requireAuth`) | L717 |
| `POST` | `/api/phase3/connectors/:id/test` | Bearer (`requireAuth`) | L769 |
| `POST` | `/api/phase3/connectors/:id/sync` | Bearer (`requireAuth`) | L807 |
| `PATCH` | `/api/phase3/connectors/:id` | Bearer (`requireAuth`) | L881 |
| `GET` | `/api/phase3/telemetry` | Bearer (`requireAuth`) | L920 |
| `GET` | `/api/phase3/macro/sync-cron` | Public / Auth Entry | L936 |
| `GET` | `/api/phase3/coa-mappings` | Bearer (`requireAuth`) | L968 |
| `PUT` | `/api/phase3/coa-mappings` | Bearer (`requireAuth`) | L975 |
| `GET` | `/api/phase3/ratios/comprehensive` | Bearer (`requireAuth`) | L1016 |
| `GET` | `/api/phase3/stress-tests` | Bearer (`requireAuth`) | L1032 |
| `POST` | `/api/phase3/stress-tests/run` | Bearer (`requireAuth`) | L1042 |
| `GET` | `/api/phase3/governance/formulas` | Bearer (`requireAuth`) | L1126 |
| `GET` | `/api/phase3/executive/integrated-overview` | Bearer (`requireAuth`) | L1138 |
| `GET` | `/api/phase3/integration/phase4-drivers` | Bearer (`requireAuth`) | L1158 |
| `POST` | `/api/phase3/integration/apply-macro-drivers` | Bearer (`requireAuth`) | L1166 |
| `GET` | `/api/phase3/commodities/overview` | Bearer (`requireAuth`) | L1233 |
| `POST` | `/api/phase3/commodities/master` | Bearer (`requireAuth`) | L1241 |
| `POST` | `/api/phase3/commodities/prices` | Bearer (`requireAuth`) | L1268 |
| `POST` | `/api/phase3/commodities/exposures` | Bearer (`requireAuth`) | L1292 |
| `DELETE` | `/api/phase3/commodities/exposures/:id` | Bearer (`requireAuth`) | L1337 |
| `GET` | `/api/phase3/sensitivity/analyses` | Bearer (`requireAuth`) | L1354 |
| `POST` | `/api/phase3/sensitivity/analyses` | Bearer (`requireAuth`) | L1360 |

### `src/server/routes/planningAndAiRoutes.ts` (19 endpoints)
| Method | Path | Auth | Line |
| --- | --- | --- | ---: |
| `GET` | `/api/scenarios` | Bearer (`requireAuth`) | L44 |
| `POST` | `/api/scenarios/simulate` | Bearer (`requireAuth`) | L64 |
| `PUT` | `/api/scenarios/:id/assumptions` | Bearer (`requireAuth`) | L268 |
| `POST` | `/api/scenarios/compare` | Bearer (`requireAuth`) | L314 |
| `GET` | `/api/macro/dashboard` | Bearer (`requireAuth`) | L342 |
| `GET` | `/api/macro/items` | Bearer (`requireAuth`) | L348 |
| `PUT` | `/api/macro/config` | Bearer (`requireAuth`) | L365 |
| `PUT` | `/api/macro/exposure` | Bearer (`requireAuth`) | L406 |
| `POST` | `/api/macro/sync-official` | Bearer (`requireAuth`) | L430 |
| `POST` | `/api/macro/sync-fx-frankfurter` | Bearer (`requireAuth`) | L479 |
| `PATCH` | `/api/macro/assessments/:id/override` | Bearer (`requireAuth`) | L519 |
| `POST` | `/api/macro/items` | Bearer (`requireAuth`) | L568 |
| `GET` | `/api/ai/status` | Bearer (`requireAuth`) | L726 |
| `GET` | `/api/ai/history` | Bearer (`requireAuth`) | L730 |
| `PATCH` | `/api/ai/:id/review` | Bearer (`requireAuth`) | L780 |
| `POST` | `/api/ai/:id/feedback` | Bearer (`requireAuth`) | L809 |
| `POST` | `/api/ai/:id/action-items` | Bearer (`requireAuth`) | L841 |
| `POST` | `/api/ai/analyze` | Bearer (`requireAuth`) | L876 |
| `GET` | `/api/reports/export-csv` | Bearer (`requireAuth`) | L967 |

### `src/server/routes/uwsaeRoutes.ts` (10 endpoints)
| Method | Path | Auth | Line |
| --- | --- | --- | ---: |
| `GET` | `/api/audit-engine/stack-preview` | Public / Auth Entry | L98 |
| `GET` | `/api/audit-engine/runs` | Public / Auth Entry | L127 |
| `POST` | `/api/audit-engine/runs` | Public / Auth Entry | L141 |
| `POST` | `/api/audit-engine/self-audit` | Public / Auth Entry | L204 |
| `GET` | `/api/audit-engine/runs/:runId` | Public / Auth Entry | L245 |
| `POST` | `/api/audit-engine/runs/:runId/control` | Public / Auth Entry | L261 |
| `POST` | `/api/audit-engine/runs/:runId/rerun-failed` | Public / Auth Entry | L277 |
| `PATCH` | `/api/audit-engine/findings/:findingId` | Public / Auth Entry | L320 |
| `GET` | `/api/audit-engine/compare` | Public / Auth Entry | L359 |
| `GET` | `/api/audit-engine/runs/:runId/export` | Public / Auth Entry | L382 |

---
> **Sinkronisasi Metrik Terverifikasi (2026-12-08):** 155 file TS/TSX (125,702 LOC) · **12 file rute / 316 endpoint** · **20 migrasi SQLite** (217 tabel unik, 8 trigger) · **43 migrasi Supabase PG** (207 tabel unik, **100% RLS**, 167 explicit policies) · **203 tabel bersama (100% core parity)** · **31 formula** · **15 peran RBAC** · **22 suite Vitest / 150 uji lulus**. Lihat laporan terbaru di `CTMS_FINAL_COMPLETION_REPORT.md`.
