# CTMS Enterprise — Operational Runbook

- **Last Verified Against Repository:** 2026-12-08

## 1. Health & Readiness Checks
- **Readiness Endpoint:** `GET /api/ready`
  - Expected: HTTP `200`, `migrationsApplied: 19`, `supabaseMigrationsCount: 42`, `backupDrReady: true`.
- **Control Tower Check:** `GET /api/control-tower/overview?tenantId=<id>&currency=IDR` (authenticated)
  - Expected: HTTP `200`, 10 live monitoring panels, EYD V Rupiah formatting, valid `asOf` timestamp.

## 2. SQLite Runtime Database Protection
- **NEVER delete the active runtime database file** specified by `CTMS_DB_PATH` (e.g., `/app/applet/11111` in the workspace environment).
- WAL mode creates sidecar files (`-wal`, `-shm`); always perform backups using SQLite online backup or while the server is quiesced.
- Automated tests ALWAYS use `:memory:` and never touch the live database file.

## 3. Incident Playbooks
### A. Elevated Exception Volume or Critical Liquidity Alert
1. Open **Financial Control Tower → 10 Panel Monitoring** and click **Pindai Exception Otomatis**.
2. Filter **Exception Center** by `CRITICAL` / `HIGH`.
3. Triage each item through `DETECTED → CLASSIFIED → ASSIGNED → UNDER_REVIEW`.
4. After resolution (`RESOLVED`), assign an **independent reviewer** (different `user_id`, e.g., `GROUP_CFO` or `COMPANY_CFO`) to perform `VERIFIED` and `CLOSED`.

### B. Emergency Segregation of Duties (SoD) Override
- If an independent verifier is unavailable during an urgent treasury cut-off:
  1. Only a `Super Admin` account may submit `sodOverrideReason` (minimum 10 characters) when transitioning `RESOLVED → VERIFIED`.
  2. The override reason, actor email, and timestamp are permanently recorded in the append-only `financial_exception_events` table and `audit_logs`.
  3. Internal Audit must review all non-empty `sod_override_reason` rows during monthly close.

### C. Gemini API Outage or Missing API Key
- No manual intervention is required for continuity: **AI Treasury Copilot** automatically falls back to `DETERMINISTIC_GROUNDED` mode, delivering exact verified SQLite `Decimal.js` tables without failing the request.
- Check server-side `GEMINI_API_KEY` configuration and outbound network access to restore optional AI narrative commentary.

### D. Dev Server / Pre-Warm Restart
- If `vite.config.ts` or backend server modules change, run `npm run build` and verify zero Workbox precache errors (keep large feature views lazy-loaded via `React.lazy`), then restart the server on port `3000`.
