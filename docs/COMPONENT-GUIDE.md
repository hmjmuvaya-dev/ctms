# COMPONENT-GUIDE.md — CTMS Enterprise Component Library

> Katalog komponen antarmuka reusable aktual pada CTMS Enterprise (`impeccable-design-engineering` v1.0.0 Part 03.5 & Part 17.3). Seluruh nama komponen, lokasi file, props, dan perilaku aksesibilitas diverifikasi langsung dari kode sumber.

---

## 1. Shared Operational Primitives (`src/components/UiPrimitives.tsx`)

| Komponen | Tujuan | Props Utama | Aksesibilitas & State |
| :--- | :--- | :--- | :--- |
| **`KpiCard`** | Kartu ringkasan metrik operasional dengan inspektor rumus & *drill-down*. | `title`, `value`, `subtitle`, `formulaId?`, `tone?` (`neutral` \| `positive` \| `warning` \| `danger`), `onInspectFormula?`, `onDrillDown?` | `font-mono tabular-nums`, `aria-label` pada tombol bantuan rumus, `whitespace-nowrap shrink-0` pada aksi `Telusuri`. |
| **`StatusBadge`** | Lencana status transaksi/entitas/dokumen non-color-only. | `status: string` | Memformat `UPPER_SNAKE_CASE` menjadi *Title Case* ramah manusia (`PENDING_APPROVAL` → `Pending Approval`) sambil menjaga kode asli di atribut `title` dan mempertahankan akronim (`FX`, `AR`, `AP`, `RLS`, `EWS`). |
| **`FormulaInspectorModal`** | Dialog detail rumus keuangan deterministik dari `FORMULA_REGISTRY`. | `formula: FormulaDefinition \| null`, `onClose` | `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, tutup via `Escape` & klik *backdrop*, `autoFocus` tombol tutup, `max-h-[90dvh] overflow-y-auto`. |
| **`ConfirmDialog`** | Dialog konfirmasi tindakan sensitif/destruktif (pengganti `window.confirm`). | `open`, `title`, `description`, `confirmLabel?`, `danger?`, `onConfirm`, `onCancel` | `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, tutup via `Escape` & klik *backdrop*, `autoFocus` tombol `Batal`. |
| **`EmptyState`** | Keadaan kosong informatif dengan panduan langkah berikutnya. | `title`, `description`, `actionLabel?`, `onAction?` | CTA berlabel aksi spesifik, kontras AA pada teks pendukung. |
| **`LoadingSkeleton`** | Kerangka muat sementara untuk daftar & tabel. | `rows?: number` | `role="status"`, `aria-live="polite"`, `sr-only` teks `"Memuat data..."`, menghormati `prefers-reduced-motion`. |
| **`ErrorState`** | Banner kegagalan pemuatan dengan mekanisme pemulihan. | `message`, `onRetry?` | `role="alert"`, tombol `Coba Lagi` `whitespace-nowrap shrink-0`. |
| **`PermissionGuard`** | Pembungkus deklaratif untuk proteksi visibilitas berbasis RBAC. | `allowed`, `fallback?`, `children` | Menyembunyikan aksi terlarang secara aman (tetap divalidasi di backend). |

---

## 2. Chart & Data Visualization (`src/components/charts/EChartCard.tsx`)

| Komponen | Tujuan | Fitur Utama | Aksesibilitas |
| :--- | :--- | :--- | :--- |
| **`EChartCanvas`** | Pembungkus inti Apache ECharts 6 dengan `ResizeObserver` otomatis & pembersihan disposal aman. | `option`, `renderer` (`canvas` \| `svg`), `height`, `onPointClick?`, `instanceRef?` | Cursor pointer hanya saat `onPointClick` tersedia. |
| **`EChartCard`** | Kartu grafik standar untuk seluruh 14 dashboard eksekutif & analitik. | `title`, `subtitle?`, `dataTag?`, `formula?`, `summaryText?`, `sourceLabel?`, `updatedAt?`, `loading?`, `error?`, ekspor **PNG/SVG**, ganti renderer Canvas/SVG, **layar penuh (`88dvh`)**, **toggle Tabel Data**. | `aria-label` di setiap tombol ikon toolbar; `aria-pressed` untuk toggle rumus, ringkasan, dan tabel data; `extractAccessibleTableData()` mengekstrak axis/pie/radar/heatmap ke `<table>` HTML (`<caption>`, `<th scope="col">`, `tabular-nums`, maks 120 baris); modal layar penuh `role="dialog"` + `Escape` + klik *backdrop*. |

---

## 3. Executive Visual Primitives (`src/features/visual-analytics/VisualDashboardPrimitives.tsx`)

| Komponen | Tujuan | Perilaku & Aksesibilitas |
| :--- | :--- | :--- |
| **`ExecKpiCard`** | Kartu KPI analitik padat dengan delta berikon arah (`ArrowUpRight`/`ArrowDownRight`), sparkline (`28px`), rumus inline, dan opsi klik navigasi. | Saat `onClick` aktif otomatis berperan sebagai tombol keyboard (`role="button"`, `tabIndex={0}`, `Enter`/`Space`); label *sentence case* tenang; tombol info rumus berlabel `aria-label` & `aria-pressed`. |
| **`DashboardHeaderBar`** | Kepala halaman dashboard lengkap dengan tombol favorit, metadata *data engine*, personalisasi layout, ekspor `CSV \| Excel \| PDF`, dan tautan modul operasional. | Semua tombol aksi memakai `whitespace-nowrap shrink-0`; tombol bintang favorit membawa `aria-pressed`. |
| **`CrossFilterBanner`** | Banner kontekstual saat pengguna menyaring lintas grafik (*cross-filter*). | Tombol hapus per dimensi filter + `Reset Filter`. |
| **`ExecutiveInsightsPanel`** | Panel temuan otomatis berbasis mesin kalkulasi (kas, arus kas, anggaran, AR, EWS, makro). | Label keparahan ramah bahasa Indonesia (`Kritis`, `Peringatan`, `Positif`, `Info`) dengan kontras AA. |
| **`DrillDownDrawer`** | Panel laci kanan (`max-w-2xl`) berisi tabel rincian transaksi/entitas dari klik titik grafik. | `role="dialog"`, `aria-modal="true"`, tutup via `Escape` & klik *backdrop*, angka `font-mono tabular-nums`. |
| **`PersonalizationDrawer`** | Laci pengaturan urutan, visibilitas, ukuran (`SM`/`MD`/`LG`/`FULL`), dan preset layout per peran (`CEO`, `CFO`, `TREASURY`, `CONTROLLER`, `RISK`). | `role="dialog"`, `aria-modal="true"`, `Escape` & klik *backdrop*, `aria-label` lengkap pada setiap kontrol geser/sembunyikan/ukuran. |
| **`widgetSpanClass(size)`** | Helper grid 12-kolom responsif (`sm`→4, `md`→6, `lg`→8, `full`→12 pada `lg+`). | Selalu `col-span-12` di layar mobile & tablet sempit. |

---

## 4. Module Inventory & Audit Primitives (`src/features/module-audit/ModuleAuditShared.tsx`)

| Komponen | Tujuan | Catatan |
| :--- | :--- | :--- |
| **`StatusTag`** | Lencana 5 dimensi status audit (*Availability, Activation, Functionality, Integration, Testing*), prioritas, dependency, dan status remediasi. | Mendukung mode `compact` untuk tabel matriks kepadatan tinggi (998 submodul). |
| **`AuditBar`** | Indikator progres horizontal dengan persentase `tabular-nums` dan warna ambang otomatis (`≥85%` hijau, `≥55%` biru, `≥30%` amber, `<30%` merah). | — |
| **`AuditDetailDrawer`** | Laci kanan (`max-w-3xl`) untuk 20 atribut audit wajib, editor 5 dimensi status, unggah bukti (sensor secret otomatis via `secretRedactor`), temuan terkait, dan riwayat *append-only*. | `role="dialog"`, `aria-modal="true"`, tutup via `Escape` & klik *backdrop*, tombol `Audit Ulang` `whitespace-nowrap shrink-0`. |

---

## 5. App Shell & PWA (`src/App.tsx`, `src/components/PWAInstallButton.tsx`)

- **Skip Link (`.skip-to-content`)**: Tautan keyboard `Loncat ke konten utama` menuju `<main id="main-content" tabIndex={-1}>`.
- **Sidebar Navigasi**: Drawer fixed di `< lg` (tutup via `Escape`, tombol `X`, atau klik backdrop) dan statis `256px` di `lg+`, dengan `aria-current="page"` pada rute aktif.
- **Global Analytical Filter Bar**: Kolapsibel di belakang tombol toggle `Filter (n)` pada viewport mobile `< md` untuk menjaga ruang *above-the-fold*, tampil penuh horizontal pada `md+`.
- **Notification Center Popover**: `aria-expanded`, `aria-haspopup="dialog"`, `role="dialog"`, tutup via `Escape` dan klik luar.
- **`PWAInstallButton` & `OfflineIndicator`**: Dukungan instalasi PWA (termasuk dialog panduan iOS Safari dengan `role="dialog"` + `Escape` + klik *backdrop*) dan deteksi status luring.
