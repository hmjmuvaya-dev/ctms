# PRODUCT.md — CTMS Enterprise

> Dokumen konteks produk permanen (sesuai standar `impeccable-design-engineering` v1.0.0 §17.1 & `ui-ux-pro-max` v1.0.0).

## 1. Identitas & Gambaran Produk
- **Nama Produk**: CTMS Enterprise — Corporate Treasury & Cash Flow Management System
- **Kategori**: Enterprise SaaS / Corporate Treasury, Cash Management & Financial Intelligence
- **Bahasa Utama**: Bahasa Indonesia (dengan istilah keuangan internasional standar PSAK/IFRS seperti DSO, DPO, DIO, CCC, DSCR, ICR, LTV, VaR, FX, EWS).
- **Cakupan Organisasi**: Multi-tenant, multi-grup korporasi, multi-entitas, dan multi-mata uang (`IDR`, `USD`, `SGD`, `EUR`, `JPY`, `CNY`, `AUD`, `GBP`).
- **Standar Akuntansi & Keuangan**: PSAK / IFRS (EBIT dengan beban D&A terinklusi dalam opex, eliminasi antar-perusahaan / intercompany, kalkulasi rasio deterministik berbasis mesin rumus terverifikasi).

## 2. Tujuan Bisnis & Prinsip Produk
1. **Visibilitas Likuiditas Real-Time**: Menyediakan satu sumber kebenaran (*single source of truth*) atas posisi kas, proyeksi arus kas 13-minggu/bulanan, modal kerja (CCC), pinjaman, covenant, dan risiko pasar.
2. **Keputusan Eksekutif Berbasis Bukti**: Setiap KPI dan grafik terhubung langsung ke definisi rumus (`FORMULA_REGISTRY`), sumber data aktual, stempel waktu pembaruan, dan *drill-down* transaksi.
3. **Kejujuran Status & Kepatuhan Audit**: Pemisahan tegas antara tenant produksi dan `SANDBOX [DEMO]`, jejak audit *append-only*, sensor kredensial otomatis (`secretRedactor`), dan status audit 5 dimensi yang terpisah (*Availability, Activation, Functionality, Integration, Testing*).
4. **Analisis AI Bertanggung Jawab**: Fitur Analis Keuangan AI menggunakan Google Gemini melalui rute proxy server (`/api/*`) dengan label eksplisit `Interpretasi AI` (terpisah dari `Data Aktual` dan `Proyeksi`).

## 3. Target Pengguna & Peran (RBAC)
Aplikasi melayani 15 peran enterprise dalam `RBAC_MATRIX` (`src/config/rbac.ts`): `SUPER_ADMIN`, `GROUP_ADMIN`, `GROUP_CFO`, `COMPANY_CFO`, `FINANCE_DIRECTOR`, `TREASURY_MANAGER`, `FINANCE_MANAGER`, `FINANCIAL_CONTROLLER`, `ACCOUNTANT`, `AP_OFFICER`, `AR_OFFICER`, `BUDGET_ANALYST`, `RISK_MANAGER`, `AUDITOR`, dan `EXECUTIVE_VIEWER`:
- **Direksi (`GROUP_CFO` / `COMPANY_CFO` / `FINANCE_DIRECTOR` / `EXECUTIVE_VIEWER`)**: Membutuhkan ringkasan eksekutif cepat, *Financial Control Tower*, *Executive Decision Workspace*, *Financial Digital Twin*, konsolidasi grup, skenario *stress test*, dan paket ekspor rapat direksi (CSV/Excel/PDF/PNG/SVG).
- **Tim Treasury & Risk (`TREASURY_MANAGER` / `RISK_MANAGER`)**: Fokus pada posisi kas per bank/entitas, *Cash Pooling Optimizer* (simulasi penasihat), eksposur FX/suku bunga/komoditas, rasio covenant, dan *Early Warning System* (EWS).
- **Controller & Operasional Keuangan (`FINANCIAL_CONTROLLER` / `FINANCE_MANAGER` / `ACCOUNTANT` / `AP_OFFICER` / `AR_OFFICER` / `BUDGET_ANALYST`)**: Mengelola *Pusat Input Data*, ledger kas, rekonsiliasi bank, invoice AR/AP, persediaan, anggaran, dan persetujuan berjenjang dengan *Segregation of Duties*.
- **Auditor & Admin Sistem (`SUPER_ADMIN` / `GROUP_ADMIN` / `AUDITOR`)**: Menggunakan *Module Inventory & System Audit* (8 Phase, 66 Modul, 998 Submodul), *Formula Laboratory*, *Schema Parity Checker*, serta *Audit Sistem (UWSAE)* untuk verifikasi kepatuhan, bukti audit, dan kesehatan kalkulasi keuangan.

## 4. Alur Pengguna Utama (*Core Journeys*)
1. **Monitoring Eksekutif Harian**: Buka `Executive Overview` atau `Financial Control Tower` → atur filter global (Tenant, Entitas/Konsolidasi, Mata Uang, Periode, Mode Actual/Forecast, Eliminasi IC) → pantau 10 panel pengawasan & siklus eksepsi 7-tahap → klik titik grafik untuk *cross-filter* / *drill-down* → inspeksi rumus KPI.
2. **Input & Impor Data Operasional**: Masuk ke `Pusat Input Data` atau `Laporan & Impor (30)` → input transaksi kas, rekening bank, invoice AR/AP, instrumen treasury, anggaran, atau impor CSV/Excel → jalankan persetujuan di `Pusat Persetujuan`.
3. **Intelijen Finansial 2.0 & Simulasi**: Buka `Intelligence Lab & Twin` → uji 31 rumus `Decimal.js` di *Formula Laboratory*, jalankan optimasi *Cash Pooling* (berlabel `SIMULATION_ADVISORY`), simulasikan *what-if* 9-tuas pada *Financial Digital Twin* (berlabel `SIMULATION`), kelola memo keputusan berbobot dengan SoD, serta pantau paritas skema & status konektor aktual.
4. **Audit Sistem & Inventaris Modul**: Buka `Module Inventory & Audit` → jalankan *Full Audit* → periksa 13 submenu (Phase/Module/Submodule matrix, *Financial Calc Audit*, *Integration Graph*, *DB & RLS Checker*, *Security Redaction*, *Export Reports*).

## 5. Arsitektur & Stack Teknis
- **Frontend**: React 19, TypeScript, Vite 8.3, Tailwind CSS v4 (`@import "tailwindcss"` + `@custom-variant dark`), Apache ECharts 6 (`EChartCard`), Lucide React, VitePWA.
- **Backend**: Node.js + Express 4.21 (`server.ts` / `src/server/appFactory.ts`), **12 file rute / 316 endpoint**, dijalankan pada port `3000`.
- **Database**:
  - Runtime lokal: `node:sqlite` (WAL mode, default `data/ctms.db` atau `CTMS_DB_PATH`) dengan **20 migrasi** (`0001`–`0020`, **217 tabel unik**, 8 trigger *append-only*).
  - Skema enterprise cloud-ready: **43 migrasi** Supabase PostgreSQL (`0001`–`0043`, **207 tabel unik**, **100% Row Level Security** dengan 167 pernyataan `CREATE POLICY` eksplisit + kebijakan `FOREACH` terotomasi, **203 tabel bersama** / **100% core parity**).
- **Cakupan Fungsional Terdaftar**: `MASTER_AUDIT_CATALOG` (8 Phase, 66 Modul, 998 Submodul), `MASTER_PROMPT_52_CATALOG` (52 Modul, 193 Grup, 1.353 Submodul), **18 Dashboard Visual ECharts** (40 grafik terdaftar), **31 Formula Terverifikasi** (`FORMULA_REGISTRY`), 19 Template Industri, 30 Laporan, **22 Suite Vitest (150 uji lulus)**, dan standar penulisan Rupiah **EYD V** (`Rp1.500.000`, `-Rp1.250.000`, `Rp0`).

## 6. Batasan & Non-Negotiables
- Port server wajib `3000` dengan HMR WebSocket dimatikan (`ws: false, hmr: false`).
- Dilarang menampilkan kredensial/API key di client atau input UI; semua pemanggilan Gemini AI wajib lewat server proxy.
- Dilarang menggunakan `window.alert` / `window.open` (lingkungan iframe).
- Dilarang mengganti data nyata dengan klaim palsu; setiap data simulasi wajib bertanda eksplisit `[DEMO]` dan terisolasi per tenant.
