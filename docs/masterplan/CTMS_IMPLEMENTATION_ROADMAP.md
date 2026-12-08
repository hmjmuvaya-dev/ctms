# CTMS Enterprise — Implementation Roadmap (Phases 0–6)

- **Last Verified Against Repository:** 2026-12-08

| Phase | Scope | Status | Key Delivered / Planned Artifacts |
| --- | --- | --- | --- |
| **Phase 0** | Technical Due Diligence & Baseline Audit | **COMPLETED** | Real source scan, static sink scan, `CTMS_CURRENT_STATE_AUDIT.md` |
| **Phase 1** | Core Ledger, Multi-Entity Org, RBAC & Approvals | **COMPLETED** | 15 roles, maker-checker, fiscal period locks, `Decimal.js` engine |
| **Phase 2** | Treasury, AR/AP, Recon, Budget & 13-Week Forecast | **COMPLETED** | Loans, covenants, FX rates, hybrid forecasting, aging, statements |
| **Phase 3** | Risk, Macro/Industry/Commodity & UWSAE Engine | **COMPLETED** | Stress tests, sensitivity matrix, UWSAE audit & verification engine |
| **Phase 4** | 52 Master Modules, 18 Dashboards, 40 ECharts & PDF 1.4 | **COMPLETED** | Unified catalog, binary PDF export, Global Search, EYD V Rupiah |
| **Phase 5** | Financial Control Tower (10 Panels) & AI Copilot | **COMPLETED** | Migrations `0019`/`0042`, 7-stage Exception SoD, 6 anomaly rules, 8 Copilot intents, 16 living master docs |
| **Phase 6** | External Production Connectors (Credential-Gated) | **READY FOR PROVISIONING** | Cloud Supabase migration apply, `GEMINI_API_KEY`, Upstash Redis REST, SMTP alert dispatch, bank H2H/ERP adapters |

## Prioritized Phase 6 Production Backlog
1. **P1 — Cloud Database Provisioning:** Run `supabase/migrations/0001..0042` against target Supabase PostgreSQL project and verify `auth.uid()` JWT claims map cleanly to `public.current_user_tenant_ids()`.
2. **P1 — Secrets & Rate Limiter:** Configure `GEMINI_API_KEY`, `UPSTASH_REDIS_REST_URL`, and `UPSTASH_REDIS_REST_TOKEN` in production secret manager.
3. **P2 — Scheduled Notifications:** Provision `SMTP_*` credentials for overdue approval, covenant warning, and critical exception email digests.
4. **P3 — Bank & ERP Connectors:** Onboard partner sandbox credentials for automated MT940/CAMT.053 pulls, ISO 20022 payment files, and ERP GL postings.
