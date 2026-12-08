# ACCESSIBILITY.md — Standar Aksesibilitas CTMS Enterprise (WCAG 2.2 AA)

> Dokumen kepatuhan & panduan engineering aksesibilitas (`impeccable-design-engineering` v1.0.0 Part 09 & Part 17.3).
> **Status Jujur**: Pemeriksaan berikut diverifikasi pada **kode sumber, perhitungan rasio kontras matematis, dan build/typecheck**. Pengujian *screen reader* langsung (NVDA/VoiceOver) dan audit otomatis browser (axe-core/Lighthouse) berstatus **Not Verified** di sandbox tanpa *headless browser*.

---

## 1. Empat Prinsip WCAG 2.2 AA (POUR)

### A. Perceivable (Dapat Dipersepsi)
- **Kontras Teks Minimum (SC 1.4.3 — AA ≥ 4.5:1 teks normal, ≥ 3:1 teks besar)**:
  - **Dark Mode (`#151D27` kartu / `#0B0F14` kanvas)**:
    - Primer `#F4F7FB` → **15.8:1** (AAA)
    - Sekunder `#A6B1BF` → **8.0:1** (AAA)
    - Muted `#8C9AB0` → **6.1:1** (AA+, ditingkatkan dari `#758397` 4.2:1 pada seluruh token CSS, `chartTheme.ts`, visual analytics, dan pusat input data)
    - Cyan `#28C7D9` → **8.6:1** | Green `#35C78A` → **8.4:1** | Yellow `#F4C95D` → **11.1:1** | Red `#F06470` → **5.9:1**
  - **Light Mode (`#FFFFFF` kartu / `#F4F6F9` kanvas)**:
    - Primer `#0F172A` → **17.9:1** (AAA)
    - Sekunder `#475569` → **7.6:1** (AAA)
    - Muted `#526074` → **6.3:1** / `text-slate-500` `#64748B` → **4.76:1** (AA, menggantikan `text-slate-400` 2.54:1)
    - Navy CTA `#0F4C81` (dengan teks putih) → **8.8:1** (AAA)
    - Cyan teks `#0E7490` → **5.4:1** (AA)
- **Bukan Hanya Warna (SC 1.4.1)**: Status memakai teks eksplisit (`StatusBadge`, `StatusTag`), delta KPI memakai ikon arah (`ArrowUpRight`/`ArrowDownRight`) dan tanda `+/-`.
- **Alternatif Non-Teks untuk Grafik (SC 1.1.1)**: Seluruh kartu grafik `EChartCard` menyediakan tombol **Tabel Data** (`Table2`) yang mengekstrak data kategori/seri ke `<table>` HTML semantik + ringkasan teks opsional (`FileText`).

### B. Operable (Dapat Dioperasikan)
- **Bypass Blocks (SC 2.4.1)**: Tautan `Loncat ke konten utama` (`.skip-to-content`) muncul saat fokus keyboard dan mengarah ke `<main id="main-content" tabIndex={-1}>`.
- **Navigasi Keyboard & Escape-to-Close (SC 2.1.1 / 2.1.2)**:
  - `Tab` / `Shift+Tab`: Menelusuri seluruh kontrol interaktif dengan fokus terlihat (`outline: 2px solid var(--ctms-cyan); outline-offset: 2px`).
  - `Enter` / `Space`: Mengaktifkan tombol, item navigasi, dan `ExecKpiCard` interaktif.
  - `Escape`: Menutup modal `FormulaInspectorModal`, `ConfirmDialog`, modal layar penuh `EChartCard`, modal panduan iOS PWA, modal transaksi/rekening `CashManagementView`, modal detail `ExecutiveDashboardView`, drawer `DrillDownDrawer`, `PersonalizationDrawer`, `AuditDetailDrawer`, popover `Pusat Notifikasi`, dan drawer sidebar mobile.
- **Reduced Motion (SC 2.3.3)**: `@media (prefers-reduced-motion: reduce)` pada `src/index.css` menonaktifkan durasi animasi, transisi, dan *smooth scroll* ke `0.01ms`.

### C. Understandable (Dapat Dipahami)
- **Bahasa Dokumen (SC 3.1.1)**: `<html lang="id">` pada `index.html`.
- **Label Konsisten & Microcopy Jelas (SC 3.3.2)**: Seluruh `<select>` filter global, input tanggal, pencarian, tombol ikon, dan dialog memiliki label atau `aria-label` deskriptif Bahasa Indonesia. Tombol generik `Submit` diganti menjadi label spesifik (`Ajukan Persetujuan`).
- **Pesan Error & Pemulihan (SC 3.3.1)**: Komponen `ErrorState` dan status error `EChartCard` memakai `role="alert"` dengan penjelasan singkat dan tombol `Coba Lagi`.

### D. Robust (Tangguh)
- **Semantic HTML & Landmark**: `<aside aria-label="Sidebar navigasi">`, `<nav aria-label="Navigasi utama">`, `<header>`, `<main id="main-content">`, `<section aria-label={title}>`, `<table>` dengan `<caption>` dan `<th scope="col">`.
- **ARIA State**: `aria-current="page"`, `aria-expanded`, `aria-haspopup="dialog"`, `aria-pressed`, `aria-modal="true"`, `role="dialog"`, `role="status"`, `aria-live="polite"`, `role="alert"`.

---

## 2. Checklist Kepatuhan (Status Jujur)

| # | Item Checklist (Impeccable Part 09.2) | Status | Catatan |
| :---: | :--- | :---: | :--- |
| 1 | Gambar/ikon informatif memiliki alt text / `aria-label` | **Verified (Code)** | Ikon dekoratif menggunakan Lucide dengan label pada tombol pembungkus. |
| 2 | Form mempunyai label yang jelas | **Verified (Code)** | Filter global, form input data, dan dialog audit memiliki `<label>` / `aria-label`. |
| 3 | Tombol ikon mempunyai accessible name | **Verified (Code)** | Sidebar, topbar, notifikasi, `EChartCard`, `VisualDashboardPrimitives`, `UiPrimitives`, `PWAInstallButton`. |
| 4 | Heading hierarchy logis (`h1` → `h2` → `h3`) | **Verified (Code)** | Judul dashboard `h1`, judul modal `h2`/`h3`, kartu grafik `h3`. |
| 5 | Kontras warna memadai (≥ 4.5:1) | **Verified (Math/Code)** | Token `#8C9AB0` (6.1:1 dark) & `#526074`/`#64748B` (6.3:1 / 4.76:1 light). |
| 6 | Focus state terlihat (`:focus-visible`) | **Verified (Code)** | Global 2px solid `var(--ctms-cyan)` offset 2px. |
| 7 | Semua fungsi dapat diakses keyboard | **Partially Verified** | Dialog & navigasi inti mendukung Tab/Enter/Escape; *live Tab-order walkthrough* di browser: `Not Verified`. |
| 8 | Error message dapat dipahami | **Verified (Code)** | Bahasa Indonesia jelas + aksi pemulihan (`Coba Lagi`). |
| 9 | Modal mempunyai manajemen fokus & `Escape` | **Verified (Code)** | `role="dialog"`, `aria-modal`, `Escape`, klik *backdrop*, `autoFocus` tombol tutup/batal pada dialog inti. *Full focus-trap library belum dipasang (P3 backlog).* |
| 10 | Informasi tidak hanya melalui warna | **Verified (Code)** | Teks status + ikon panah delta + label dataTag. |
| 11 | Reduced motion didukung | **Verified (Code)** | `@media (prefers-reduced-motion: reduce)` aktif di `src/index.css`. |
| 12 | Verifikasi screen reader aktual (NVDA / VoiceOver) | **Not Verified** | Memerlukan pengujian manual perangkat pengguna / CI Playwright + axe-core. |
