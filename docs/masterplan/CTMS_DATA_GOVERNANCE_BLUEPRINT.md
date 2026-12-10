# CTMS Enterprise — Data Governance, Quality & Lineage Blueprint

**Tanggal:** 2026-12-08  

## 1. Pilar Tata Kelola Data
- **Lineage Transparan:** Setiap KPI terhubung ke `FORMULA_REGISTRY` (versi rumus, definisi matematis, *rounding policy*, *zero denominator handling*) dan *drill-down* ke baris transaksi sumber.
- **Standarisasi Moneter & Bahasa:** Format Rupiah mengikuti **EYD V** (`Rp1.500.000`, `-Rp1.250.000`, `Rp0`) melalui utilitas terpusat `src/lib/financial-engine/decimalUtils.ts`. Penyimpanan nominal menggunakan string desimal presisi penuh (`*_decimal TEXT` di SQLite, `NUMERIC` di PostgreSQL).
- **Klasifikasi Label Data Wajib:**
  - `ACTUAL` — catatan operasional/akuntansi tersimpan
  - `FORECAST` — proyeksi arus kas & anggaran
  - `SIMULATION` / `SIMULATION_ADVISORY` — hasil Digital Twin & Cash Pooling
  - `[DEMO]` — tenant sandbox terisolasi
  - `AI_INTERPRETATION` — narasi AI Copilot yang disandarkan pada angka DB terverifikasi
- **Immutability & Retensi:** Tabel `audit_logs`, `audit_history`, `financial_exception_events`, dan `executive_decision_events` bersifat *append-only* pada level database.
