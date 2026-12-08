# MASTER.md — CTMS Enterprise Design System (UI/UX Pro Max)

> Single Source of Truth arsitektur desain untuk CTMS Enterprise (`ui-ux-pro-max` v1.0.0 §5.4 & §19).
> **Aturan Hierarki**: File ini berlaku global. Override spesifik halaman berada di `design-system/ctms-enterprise/pages/<page>.md` dan hanya boleh mempersempit/menyesuaikan layout halaman terkait, bukan membatalkan aturan kontras atau aksesibilitas global.

## 1. Profil Sistem & Design Dials
- **Produk**: CTMS Enterprise (Corporate Treasury & Cash Flow Management System)
- **Gaya Visual**: Modern Enterprise + Financial Terminal (Dark-Primary `#0B0F14`, Light-Secondary `#F4F6F9`)
- **Design Dials**:
  - `Variance`: **3 / 10** — grid 12-kolom disiplin, ritme kartu seragam, variasi visual diarahkan ke jenis grafik (waterfall, candlestick/bar, sankey, radar, heatmap, treemap).
  - `Motion`: **2 / 10** — cepat, tenang, *compositor-only* (`--ctms-motion-fast: 150ms`, `--ctms-motion-base: 220ms`, `--ctms-ease-out: cubic-bezier(0.16, 1, 0.3, 1)`). Zero *bounce* / *parallax* / dekorasi bergerak.
  - `Density`: **8 / 10** — kepadatan analitis tinggi untuk CFO/Treasury, namun setiap grup informasi tetap dibingkai batas 1px (`--ctms-border`) dan spasi minimal 12–16px.

## 2. Arsitektur Token 3-Lapis
1. **Primitive (`tokens.json#primitive`)**: Skala warna mentah (`slate`, `obsidian`, `cyan`, `navy`, `emerald`, `amber`, `rose`, `violet`, `blue`), skala spasi 4px (`0`–`16`), radius (`4px`–`16px`), font families, durasi motion.
2. **Semantic (`tokens.json#semantic.dark` & `.light`)**: Peran permukaan (`bg.main`, `bg.secondary`, `bg.card`, `bg.elevated`), batas (`border.default`, `border.subtle`), teks (`text.primary`, `text.secondary`, `text.muted`), aksen (`accent.primary`, `accent.cta`), status (`status.positive`, `status.warning`, `status.danger`, `status.info`).
3. **Component (`tokens.json#component`)**: Dimensi spesifik `sidebar` (`256px`), `topbar` (`56px`), `kpiCard` (`radius 12px`, `padding 14px–20px`), `chartCard` (`radius 12px`, default height `290px`), `table` (compact cell padding `8px 12px`), `control` (min hit-target nyaman, `whitespace-nowrap shrink-0`), `focusRing` (`2px solid var(--ctms-cyan)`, `offset 2px`).

## 3. Aturan Tipografi & Teks Tangguh (*Resilient Text*)
- Font terpasang: `Plus Jakarta Sans` (display), `DM Sans` (body), `JetBrains Mono` (angka/rumus/kode).
- Semua angka moneter, persentase, rasio, dan tanggal dalam tabel/KPI wajib `tabular-nums`.
- **Single-line protection**: Tombol navigasi atas, tombol ekspor (CSV/Excel/PDF), tombol tema, dan toggle filter wajib `whitespace-nowrap shrink-0`.
- **Overflow protection**: Flex child yang memuat teks dinamis (nama entitas, deskripsi transaksi, judul grafik) wajib `min-w-0` + `truncate` atau `break-words` (khusus detail drawer).
- **Keterbacaan Bahasa Indonesia**: Teks Bahasa Indonesia rata-rata 15–25% lebih panjang dari Bahasa Inggris; hindari tombol tetap sempit (`w-20`) dan hindari `uppercase` pada label panjang.

## 4. Kontras & Tema Ganda (*Dual Theme Parity*)
- Tailwind CSS v4 menggunakan `@custom-variant dark (&:where(.dark, .dark *));`.
- Dilarang menggunakan filter `invert` atau `!important` global untuk memaksa tema gelap.
- Rasio kontras minimal **4.5:1** untuk seluruh teks normal (termasuk label muted: `#8C9AB0` di dark = **6.1:1**, `#526074` di light = **6.3:1**).
- Komponen `StatusBadge` & `StatusTag` memakai label manusiawi (*title case*) disertai latar lembut, border tegas, dan kontras tinggi — bukan sekadar titik warna.

## 5. Checklist Anti-Pattern Global
- [x] Zero emoji sebagai ikon UI (100% Lucide React 1.5–2px stroke).
- [x] Zero `border-l-4` stripe dekoratif pada kartu.
- [x] Zero `animate-pulse` pada elemen non-loading (hanya dipakai pada skeleton muat & bar progres aktif).
- [x] Zero pill `rounded-full` untuk metadata statis / dataTag.
- [x] Zero `window.alert` / `window.open`.
- [x] Semua modal/drawer/popover mendukung `Escape` & klik backdrop.
- [x] Semua `EChartCard` menyediakan tampilan **Tabel Data** alternatif yang aksesibel.
- [x] Mobile `< md` merangkum filter bar global di balik toggle `Filter`.

## 6. Tata Kelola Perubahan
Setiap komponen UI baru atau refaktor wajib:
1. Mereferensikan token `--ctms-*` atau pasangan warna standar (`#DCE3EC`/`#293544`, `#FFFFFF`/`#151D27`, `#0B0F14`/`#F4F6F9`).
2. Diverifikasi di kedua tema (dark & light) dan viewport mobile (`360px`/`390px`) serta desktop (`1280px`+).
3. Tidak merusak kontrak API, logika kalkulasi keuangan, atau suite uji Vitest.
4. Mencatat hasil audit baru di `/docs/DESIGN-REVIEW.md` secara jujur (`Verified` vs `Not Verified`).
