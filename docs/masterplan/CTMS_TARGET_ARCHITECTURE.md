# CTMS Enterprise — Target Architecture & ADRs

**Tanggal:** 2026-12-08  

## 1. Gambaran Lapisan Arsitektur
```
[Browser / PWA — React 19 + Vite 8.3 + Tailwind v4 + ECharts 6]
        │  HTTPS JSON + Bearer Opaque Session Token (zero API keys in client)
        ▼
[Express 4.21 API Server — server.ts / src/server/appFactory.ts :3000]
  ├─ Security Layer: requireAuth, RBAC_MATRIX (15 roles), resolveScopeCompanyIds (tenant+company DB check), rateLimiter
  ├─ 12 Route Modules (316 endpoints) + Zod v4 Schema Validation
  ├─ 20 Service Modules (Decimal.js Financial Engine, Control Tower, AI Copilot Proxy, Intelligence 2.0, Schema Parity)
  └─ Secret Redaction Layer (secretRedactor.ts)
        │
        ├─► [Local Authoritative Runtime] node:sqlite (WAL, foreign_keys=ON, 20 migrations, 217 tables, 8 triggers)
        ├─► [Cloud Ready Parity] Supabase PostgreSQL (43 migrations, 207 tables, 100% RLS, 167 explicit policies)
        └─► [Optional Server Proxies] Gemini AI (GEMINI_API_KEY), Redis REST (RATE_LIMIT_REDIS_URL), SMTP (SMTP_HOST)
```

## 2. Architecture Decision Records (ADRs)
- **ADR-001 — Single Authoritative Runtime (No Automatic Dual-Write):** Runtime lokal menggunakan `node:sqlite` WAL sebagai sumber tunggal kebenaran. Supabase PostgreSQL dipelihara paritas skema 100% untuk cutover cloud terencana tanpa dual-write yang berisiko *split-brain*.
- **ADR-002 — Pure `Decimal.js` Evaluator (Zero `eval()`):** Seluruh evaluasi formula di *Formula Laboratory* menggunakan fungsi terketik statis berbasis `Decimal.js` guna menghilangkan risiko eksekusi kode arbitrer dan kesalahan presisi IEEE-754.
- **ADR-003 — Strict Separation of Simulation vs Posted Records:** *Cash Pooling Optimizer* (`SIMULATION_ADVISORY`) dan *Financial Digital Twin* (`SIMULATION`) dilarang memutasi `bank_accounts` atau `cash_transactions`.
- **ADR-004 — Append-Only Governance History with SoD:** Riwayat audit, eksepsi, dan keputusan eksekutif dilindungi trigger database anti-`UPDATE`/`DELETE` dan aturan *Segregation of Duties* di server.
- **ADR-005 — Entity Ownership Check in Shared Scope Resolver:** `resolveScopeCompanyIds` memverifikasi kepemilikan `companies(id, tenant_id)` untuk semua peran termasuk `GROUP`.
