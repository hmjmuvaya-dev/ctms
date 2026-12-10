# CTMS Enterprise — UI/UX Architecture & Accessibility Plan

**Tanggal:** 2026-12-08  
**Acuan Token:** `DESIGN.md`, `design-system/ctms-enterprise/MASTER.md`  

## 1. Sistem Tema Ganda Terverifikasi WCAG 2.2 AA
- **Dark Mode (Primary Terminal):** Kanvas `#0B0F14`, sidebar/drawer `#111821`, kartu `#151D27`, elevated `#1B2633`, border `#293544`, aksen cyan `#28C7D9` (8,6:1), teks primer `#F4F7FB` (15,8:1), muted `#8C9AB0` (6,1:1).
- **Light Mode (Print / Board Pack):** Kanvas `#F4F6F9`, kartu `#FFFFFF`, elevated `#F8FAFC`, border `#DCE3EC`, aksen navy `#0F4C81` (8,8:1), teks primer `#0F172A` (17,9:1), muted `#526074` (6,3:1).
- **Tipografi 2+1:** `Plus Jakarta Sans` (display), `DM Sans` (UI body), `JetBrains Mono` dengan `tabular-nums` (seluruh nominal, rasio, kode, dan timestamp).

## 2. Disiplin Komponen & Aksesibilitas
- **Zero Anti-Patterns:** Tanpa `border-l-4` dekoratif, tanpa titik *pulsing* dekoratif, tanpa clutter *pill* `rounded-full`, tanpa emoji sebagai ikon UI, tanpa `window.alert`/`confirm`/`open`.
- **Keyboard & Dialog:** Seluruh modal & slide-over drawer (termasuk *Decision Detail & SoD Drawer* baru di `FinancialIntelligenceSuiteView.tsx`) mendukung `role="dialog"`, `aria-modal="true"`, tombol tutup berlabel, klik backdrop, dan tombol `Escape`.
- **Alternatif Grafik Aksesibel:** Setiap `EChartCard` menyediakan toggle **Tabel Data** + ekspor PNG/SVG.
- **Responsif & PWA:** Dukungan `100dvh`, *iOS safe-area*, filter bar mobile ringkas, serta *Service Worker* & manifest PWA melalui `VitePWA`.
