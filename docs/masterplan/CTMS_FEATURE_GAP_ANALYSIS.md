# CTMS Enterprise — Feature Gap & Maturity Analysis

**Tanggal Evaluasi:** 2026-12-08  

| Kapabilitas | Domain | Status Jujur | Bukti Implementasi / Catatan |
| :--- | :--- | :--- | :--- |
| Multi-tenant, multi-grup, multi-entitas, 8 mata uang | Core Foundation | **Verified** | `0001`–`0020` SQLite, `0001`–`0043` PG, 15 peran RBAC |
| 18 Dashboard Visual & 40 Grafik ECharts | Analytics & BI | **Verified** | `src/config/masterPrompt52Catalog.ts`, `EChartCard` + export PNG/SVG + Tabel Data |
| Financial Control Tower (10 Panel + Eksepsi 7-Tahap) | Control & Governance | **Verified** | `0019`/`0042`, `FinancialControlTowerView.tsx`, SoD & append-only |
| Governed AI Treasury Copilot + 6 Aturan Anomali | AI Intelligence | **Verified** | Fallback deterministik aktif; mode Gemini live membutuhkan `GEMINI_API_KEY` |
| Formula Laboratory (31 rumus, 21 interaktif) | Intelligence 2.0 | **Verified** | `/api/intelligence/formula-lab*`, persistensi `formula_lab_runs` |
| Cash Pooling Optimization Engine | Intelligence 2.0 | **Verified** | `/api/intelligence/cash-pooling/*`, tag `SIMULATION_ADVISORY`, tanpa eksekusi bank otomatis |
| Financial Digital Twin (9 tuas *what-if*) | Intelligence 2.0 | **Verified** | `/api/intelligence/digital-twin/simulate`, tag `SIMULATION`, 7 node + 3 covenant |
| Executive Decision Workspace (Skor Berbobot + SoD) | Intelligence 2.0 | **Verified** | `/api/intelligence/decisions*`, `0020`/`0043`, trigger append-only |
| Automated SQLite ↔ PG Schema Parity Checker | Engineering Ops | **Verified** | `GET /api/intelligence/schema-parity` (100% core parity, 100% RLS) |
| Integration Operations Center (10 konektor) | Integrations | **Verified** | `GET /api/intelligence/connectors` (status jujur dari `process.env` & DB) |
| Standar Penulisan Rupiah EYD V | Localization | **Verified** | `formatCurrencyDisplay` + uji unit & golden test |
| Bank Host-to-Host / SNAP BI Live (MT940/CAMT.053) | External Banking | **Credential-Gated** | Membutuhkan kontrak partner bank, sertifikat mTLS/SNAP BI, dan sandbox; gunakan impor CSV/Excel |
| ERP / General Ledger Real-Time Connector (SAP/Oracle) | External ERP | **Credential-Gated** | Skema & mapping siap; menunggu kredensial ERP pelanggan |
| Supabase Cloud Live Cutover | Cloud Infrastructure | **Credential-Gated** | 43 migrasi 100% RLS siap; menunggu `SUPABASE_URL` & `SUPABASE_ANON_KEY` |
| Distributed Rate Limit (Redis REST) | Scale & Security | **Credential-Gated** | Siap via `RATE_LIMIT_REDIS_URL` & `RATE_LIMIT_REDIS_TOKEN` (fallback in-memory aktif) |
| SMTP Outbound Email Alerts | Notifications | **Credential-Gated** | Siap via `SMTP_HOST` (notifikasi in-app aktif) |
