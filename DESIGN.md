# DESIGN.md — CTMS Enterprise Design System

> Dokumen arsitektur & engineering desain resmi CTMS Enterprise (diselaraskan dengan `impeccable-design-engineering` v1.0.0 §17.2 dan `ui-ux-pro-max` v1.0.0).

## 1. Surface Brief
```yaml
product: "CTMS Enterprise — Corporate Treasury & Cash Flow Management System"
domain: "Enterprise Fintech / Corporate Treasury & Financial Intelligence"
archetype: "Data-Dense Executive Dashboard & Multi-Module Operational Workspace"
visual_direction: "Modern Enterprise + Financial Terminal (Dark-Primary, High-Clarity Dual Theme)"
brand_voice: "Otoritatif, presisi, tenang, transparan, siap-audit"
primary_theme: "dark"
secondary_theme: "light"
density_mode: "high-density compact analytical"
design_dials:
  variance: 3        # 1-10: grid 12-kolom presisi, konsisten antar 18 dashboard & modul operasional
  motion: 2          # 1-10: mikro-interaksi cepat & tenang (150ms ease-out), menghormati reduced-motion
  density: 8         # 1-10: kepadatan data finansial tinggi dengan whitespace pemisah yang terukur
accessibility_target: "WCAG 2.2 AA (kontras >= 4.5:1 teks normal, >= 3:1 teks besar & komponen UI)"
responsive_targets: "360px (mobile), 390px (iPhone/iOS Chrome 100dvh), 768px (tablet), 1280px (laptop), 1440px+ (desktop/1600px max container)"
```

## 2. Prinsip Desain & Identitas Visual
1. **Presisi Terminal Finansial, Ketenangan Enterprise**: Permukaan gelap obsidian-slate (`#0B0F14` → `#111821` → `#151D27` → `#1B2633`) mengurangi kelelahan mata pada sesi analisis panjang, sementara mode terang (`#F4F6F9` → `#FFFFFF` → `#F8FAFC`) siap cetak (*board pack*) dan lingkungan rapat terang.
2. **Satu Aksen Utama + Semantik Terukur**:
   - Aksen utama: **Treasury Cyan** (`#28C7D9` dark / `#0891B2` light) dan **Corporate Navy** (`#0F4C81` untuk CTA solid mode terang & aksen operasional).
   - Warna semantik **tidak pernah** dipakai sendirian tanpa label/ikon/arah panah (WCAG 1.4.1 *Use of Color*).
3. **Hirarki Angka Mutlak (`tabular-nums`)**: Semua nilai mata uang, rasio, persentase, timestamp, dan kolom tabel numerik wajib menggunakan `JetBrains Mono` atau `font-variant-numeric: tabular-nums` agar desimal dan digit sejajar vertikal.
4. **Permukaan Tersinkronisasi**: Seluruh komponen operasional (`UiPrimitives.tsx`) dan visual eksekutif (`VisualDashboardPrimitives.tsx`, `EChartCard.tsx`) memakai pasangan token batas & latar yang sama (`#DCE3EC`/`#FFFFFF` di light, `#293544`/`#151D27` di dark).

## 3. Sistem Warna & Rasio Kontras Terverifikasi (WCAG 2.2 AA)

### Dark Mode (Primary)
| Token Semantik | Hex | Penggunaan | Kontras pada `#151D27` | Status |
| :--- | :--- | :--- | :---: | :--- |
| `--ctms-bg-main` | `#0B0F14` | Kanvas aplikasi | — | Surface L0 |
| `--ctms-bg-secondary` | `#111821` | Sidebar, topbar, filter bar, drawer | — | Surface L1 |
| `--ctms-bg-card` | `#151D27` | Kartu KPI, kartu grafik, tabel | — | Surface L2 |
| `--ctms-bg-elevated` | `#1B2633` | Hover state, popover elevated | — | Surface L3 |
| `--ctms-border` | `#293544` | Garis batas kartu & kontrol 1px | — | Structural |
| `--ctms-text-primary` | `#F4F7FB` | Judul, angka KPI, teks utama | **15.8:1** | AAA |
| `--ctms-text-secondary` | `#A6B1BF` | Subjudul, label deskriptif, legend | **8.0:1** | AAA |
| `--ctms-text-muted` | `#8C9AB0` | Metadata, sumber data, caption *(ditingkatkan dari `#758397` 4.2:1)* | **6.1:1** | AA+ |
| `--ctms-cyan` | `#28C7D9` | Aksen interaktif, fokus, seri utama | **8.6:1** | AAA |
| `--ctms-green` | `#35C78A` | Positif / surplus / lulus | **8.4:1** | AAA |
| `--ctms-yellow` | `#F4C95D` | Peringatan / sandbox demo | **11.1:1** | AAA |
| `--ctms-red` | `#F06470` | Defisit / kritis / error | **5.9:1** | AA+ |

### Light Mode (Secondary / Print-Friendly)
| Token Semantik | Hex | Penggunaan | Kontras pada `#FFFFFF` | Status |
| :--- | :--- | :--- | :---: | :--- |
| `--ctms-bg-main` | `#F4F6F9` | Kanvas aplikasi | — | Surface L0 |
| `--ctms-bg-card` | `#FFFFFF` | Kartu, sidebar, header, drawer | — | Surface L1 |
| `--ctms-bg-elevated` | `#F8FAFC` | Input, thead, blok rumus | — | Surface L2 |
| `--ctms-border` | `#DCE3EC` | Garis batas kartu & kontrol 1px | — | Structural |
| `--ctms-text-primary` | `#0F172A` | Judul, angka KPI, teks utama | **17.9:1** | AAA |
| `--ctms-text-secondary` | `#475569` | Subjudul, teks pendukung | **7.6:1** | AAA |
| `--ctms-text-muted` | `#526074` | Metadata, sumber data, caption *(menggantikan `text-slate-400` 2.54:1)* | **6.3:1** | AA+ |
| `--ctms-brand-navy` | `#0F4C81` | CTA solid light mode, link drill-down | **8.8:1** | AAA |
| `--ctms-cyan` | `#0891B2` | Aksen analitik (ikon/border/teks besar) | **3.7:1** (`#0E7490` 5.4:1 untuk teks kecil) | AA |

## 4. Sistem Tipografi (2+1 Pairing)
- **Display (`--font-display`)**: `Plus Jakarta Sans` (500–800) — judul halaman (`h1`), judul kartu (`h2`/`h3`), nama brand. `text-wrap: balance`.
- **Body (`--font-sans`)**: `DM Sans` (400–700) — label, navigasi, paragraf, formulir, dialog. `font-feature-settings: "cv02", "cv03", "cv04", "cv11"`.
- **Data / Mono (`--font-mono`)**: `JetBrains Mono` (400–700) — angka KPI, sel moneter, rumus matematika, kode modul, timestamp. Wajib `tabular-nums`.
- **Aturan Label Mikro**: Hindari teriakan `uppercase tracking-wider` berlebihan pada label KPI, tag sumber data, dan baris notifikasi; gunakan *sentence/title case* `11px–12px` agar lebih cepat dipindai dan ramah multibahasa.

## 5. Grid, Spasi & Responsivitas
- **Skala Spasi**: Kelipatan 4px (`gap-2` 8px, `gap-3` 12px, `gap-4` 16px, padding kartu `p-3.5` / `p-4` / `p-5`).
- **Kontainer Utama**: `max-w-[1600px]`, padding `p-4 lg:p-6`, dukungan *iOS safe-area* (`env(safe-area-inset-bottom)` + `viewport-fit=cover`).
- **Viewport Mobile (`100dvh`)**: Shell akar memakai `.ctms-app-shell` (`min-height: 100vh; min-height: 100dvh;`) agar tidak terpotong bilah alamat Chrome/Safari iOS.
- **Bilah Filter Mobile**: Pada layar `< md`, 7+ kontrol *Global Analytical Filter Bar* diringkas di balik tombol toggle `Filter` (menampilkan jumlah filter aktif) sehingga tinggi header mobile tetap ringkas.

## 6. Pola Komponen & Aksesibilitas (WCAG 2.2 AA)
- **Skip Link**: Tautan keyboard `Loncat ke konten utama` (`#main-content`) muncul saat `:focus-visible`.
- **Keyboard & Dialog**: Semua modal/drawer (`FormulaInspectorModal`, `ConfirmDialog`, `EChartCard` fullscreen, `DrillDownDrawer`, `PersonalizationDrawer`, `AuditDetailDrawer`) memiliki `role="dialog"`, `aria-modal="true"`, `aria-labelledby`/`aria-label`, tombol tutup berlabel, klik *backdrop* untuk menutup, dan dukungan tombol `Escape`.
- **Popover Notifikasi**: Memiliki `aria-expanded`, `aria-haspopup="dialog"`, tutup via `Escape`, dan tutup via klik luar.
- **Alternatif Grafik Aksesibel**: Setiap `EChartCard` menyediakan tombol toggle **Tabel Data** (`Table2`, `aria-pressed`) yang mengekstrak label kategori & seri numerik dari opsi ECharts secara dinamis ke tabel HTML `tabular-nums` yang dapat dibaca keyboard dan *screen reader*.
- **Reduced Motion**: Semua transisi (`150ms cubic-bezier(0.16, 1, 0.3, 1)`) dinonaktifkan otomatis di `@media (prefers-reduced-motion: reduce)`.

## 7. Aturan Anti-Slop (Strict)
- Dilarang: *gradient text* neon/hiasan, `border-l-4` accent stripe pada kartu, pill enclosure `rounded-full` untuk metadata statis, titik *pulsing* dekoratif, komentar `//` palsu sebagai subjudul UI, atau skeleton/teks kosong tanpa aksi pemulihan.
- Wajib: `whitespace-nowrap shrink-0` pada kontrol satu baris (tombol header, tab, filter toggle), `min-w-0` + `truncate` pada teks dalam flex container, serta pemisahan status `Loading` (`role="status"`), `Error` (`role="alert"` + tombol `Coba Lagi`), dan `Empty` (instruksi jelas).

## 8. Sumber Token Terkait
- Master UI/UX Pro Max: `/design-system/ctms-enterprise/MASTER.md`
- Token JSON (3-layer): `/design-system/ctms-enterprise/tokens.json`
- Token CSS: `/design-system/ctms-enterprise/tokens.css` (tersinkron dengan `/src/index.css`)
- Override Halaman: `/design-system/ctms-enterprise/pages/dashboard.md`, `/design-system/ctms-enterprise/pages/module-audit.md`
- Laporan Audit & Skor: `/docs/DESIGN-REVIEW.md`
