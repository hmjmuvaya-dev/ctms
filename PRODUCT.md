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
Aplikasi melayani 15 peran enterprise dalam `RBAC_MATRIX` (antara lain `SUPER_ADMIN`, `TENANT_ADMIN`, `CFO`, `CEO`, `TREASURY_DIRECTOR`, `TREASURY_MANAGER`, `TREASURY_ANALYST`, `CONTROLLER`, `FINANCE_MANAGER`, `AP_SPECIALIST`, `AR_SPECIALIST`, `RISK_OFFICER`, `AUDITOR`, `EXTERNAL_AUDITOR`, `VIEWER`):
- **Direksi (CEO / CFO)**: Membutuhkan ringkasan eksekutif cepat, *Executive Insights*, konsolidasi grup, skenario *stress test*, dan paket ekspor rapat direksi (CSV/Excel/PDF/PNG/SVG).
- **Tim Treasury & Risk**: Fokus pada posisi kas per bank/entitas, *cash pooling*, eksposur FX/suku bunga/komoditas, rasio covenant, dan *Early Warning System* (EWS).
- **Controller & Operasional Keuangan**: Mengelola *Pusat Input Data*, ledger kas, rekonsiliasi bank, invoice AR/AP, persediaan, anggaran, dan persetujuan berjenjang.
- **Auditor & Admin Sistem**: Menggunakan *Module Inventory & System Audit* (8 Phase, 66 Modul, 998 Submodul) serta *Audit Sistem (UWSAE)* untuk verifikasi kepatuhan, bukti audit, dan kesehatan kalkulasi keuangan.

## 4. Alur Pengguna Utama (*Core Journeys*)
1. **Monitoring Eksekutif Harian**: Buka `Executive Overview` → atur filter global (Tenant, Entitas/Konsolidasi, Mata Uang, Periode, Mode Actual/Forecast, Eliminasi IC) → klik titik grafik untuk *cross-filter* / *drill-down* → inspeksi rumus KPI.
2. **Input & Impor Data Operasional**: Masuk ke `Pusat Input Data` atau `Laporan & Impor (30)` → input transaksi kas, rekening bank, invoice AR/AP, instrumen treasury, anggaran, atau impor CSV/Excel → jalankan persetujuan di `Pusat Persetujuan`.
3. **Simulasi & Mitigasi Risiko**: Buka `Kelola Budget & Skenario` / dashboard `Risk & EWS` → uji skenario *what-if* & shock makro → pantau dampak ke kas minimum, DSCR, dan CCC.
4. **Audit Sistem & Inventaris Modul**: Buka `Module Inventory & Audit` → jalankan *Full Audit* → periksa 13 submenu (Phase/Module/Submodule matrix, 34 formula *Financial Calc Audit*, *Integration Graph*, *DB & RLS Checker*, *Security Redaction*, *Export 13 Reports*).

## 5. Arsitektur & Stack Teknis
- **Frontend**: React 19, TypeScript, Vite 6, Tailwind CSS v4 (`@import "tailwindcss"` + `@custom-variant dark`), Apache ECharts 6 (`EChartCard`), Lucide React, VitePWA.
- **Backend**: Node.js + Express (`server.ts` / `src/server/appFactory.ts`), dijalankan pada port `3000`.
- **Database**:
  - Runtime lokal: SQLite (`data/ctms.db`) dengan **17 migrasi** (`0001`–`0017`, termasuk 13 tabel `module_inventory_audit`).
  - Skema enterprise cloud-ready: **40 migrasi** Supabase PostgreSQL (`0001`–`0040`, **193 tabel**, **100% Row Level Security** dengan 139 kebijakan RLS terverifikasi).
- **Cakupan Fungsional Terdaftar**: 8 Phase, 66 Modul, 998 Submodul, 14 Dashboard Visual ECharts, 18 Modul Inti Treasury, 19 Template Industri, 30 Laporan, 34 Kasus Uji Formula Keuangan (`FC-01`–`FC-34`), 16 Edge Integrasi.

## 6. Batasan & Non-Negotiables
- Port server wajib `3000` dengan HMR WebSocket dimatikan (`ws: false, hmr: false`).
- Dilarang menampilkan kredensial/API key di client atau input UI; semua pemanggilan Gemini AI wajib lewat server proxy.
- Dilarang menggunakan `window.alert` / `window.open` (lingkungan iframe).
- Dilarang mengganti data nyata dengan klaim palsu; setiap data simulasi wajib bertanda eksplisit `[DEMO]` dan terisolasi per tenant.
