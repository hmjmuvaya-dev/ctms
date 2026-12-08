# AGENTS.md — CTMS Enterprise AI Design & Engineering Guidelines

> Kontrak kerja permanen untuk AI Coding & Design Agents pada repositori **CTMS Enterprise** (mengacu pada `PRODUCT.md`, `DESIGN.md`, `design-system/ctms-enterprise/MASTER.md`, dan `skills/impeccable-design-engineering/SKILL.md` v1.0.0).

## 1. Dokumen Konteks Wajib Baca
Sebelum mengubah UI, desain, atau arsitektur komponen, rujuk dokumen berikut:
1. `PRODUCT.md` — tujuan bisnis, 15 peran RBAC, alur pengguna, arsitektur 8 Phase / 66 Modul / 998 Submodul, dan batasan teknis.
2. `DESIGN.md` — *Surface Brief*, arah visual (*Modern Enterprise + Financial Terminal*), pasangan warna dark/light terverifikasi WCAG 2.2 AA, tipografi 2+1, spasi, aksesibilitas, dan aturan anti-slop.
3. `design-system/ctms-enterprise/MASTER.md` + `tokens.json` + `tokens.css` — *Single Source of Truth* token 3-lapis (primitive, semantic, component) dan override halaman (`pages/`).
4. `docs/COMPONENT-GUIDE.md` — katalog komponen reusable CTMS.
5. `docs/ACCESSIBILITY.md` — standar WCAG 2.2 AA, navigasi keyboard, dan alternatif tabel grafik.
6. `docs/DESIGN-REVIEW.md` — laporan audit 15-bagian, rubrik 10-dimensi Impeccable (0–10), rubrik UI/UX Pro Max (0–100), dan *Final Release Gate* (1–7).
7. `skills/impeccable-design-engineering/SKILL.md` — master skill v1.0.0 (24 design commands & operating protocol).

## 2. Prinsip Operasional Inti
- **Brief Wins**: Instruksi eksplisit pengguna adalah prioritas tertinggi. Jangan mengubah brand, warna utama (`#28C7D9` cyan / `#0F4C81` navy / `#0B0F14` obsidian dark / `#F4F6F9` light), atau font (`Plus Jakarta Sans` + `DM Sans` + `JetBrains Mono`) tanpa persetujuan.
- **Refinement Preserves, Redesign Replaces**: Perbaikan visual/UX wajib mempertahankan 100% fitur, kontrak API, skema SQLite/Supabase, aturan RLS, formula keuangan PSAK/IFRS, dan test suite.
- **Inspect Before Implement**: Periksa kode aktual sebelum mengedit; gunakan ulang primitives yang ada (`UiPrimitives.tsx`, `VisualDashboardPrimitives.tsx`, `EChartCard.tsx`, `ModuleAuditShared.tsx`).
- **No False Completion**: Jangan pernah mengklaim fitur/tampilan "verified" tanpa bukti pengujian aktual. Gunakan status jujur: `Implemented`, `Tested`, `Verified`, `Not Verified`, `Blocked`.

## 3. Konvensi Desain & Kode CTMS
- **Token Permukaan Terpadu**:
  - Light: kanvas `#F4F6F9`, kartu `#FFFFFF`, elevated `#F8FAFC`, border `#DCE3EC`, teks primer `#0F172A`, sekunder `#475569`, muted `#526074` (≥ 6.3:1).
  - Dark (Primary): kanvas `#0B0F14`, sekunder/sidebar/drawer `#111821`, kartu `#151D27`, elevated `#1B2633`, border `#293544`, teks primer `#F4F7FB`, sekunder `#A6B1BF`, muted `#8C9AB0` (≥ 6.1:1).
  - Hindari `text-slate-400` di light mode (kontras 2.54:1 < 4.5:1) dan `#758397` di dark mode (4.2:1 < 4.5:1).
- **Angka Keuangan**: Selalu gunakan `font-mono tabular-nums`, satuan mata uang/rasio konsisten, dan perataan kanan pada kolom angka tabel.
- **Teks & Kontrol Tangguh**: Gunakan `whitespace-nowrap shrink-0` pada tombol/tab satu baris, `min-w-0` + `truncate` pada teks dalam flex container, serta *sentence/title case* yang tenang (hindari `uppercase` berlebihan).
- **Aksesibilitas Dialog & Grafik**:
  - Setiap modal/drawer wajib `role="dialog"`, `aria-modal="true"`, label aksesibel (`aria-labelledby`/`aria-label`), tutup via `Escape`, dan klik *backdrop*.
  - Setiap tombol ikon wajib memiliki `aria-label` (dan `aria-pressed`/`aria-expanded` bila stateful).
  - Visualisasi ECharts wajib memakai `EChartCard` agar mewarisi ekspor PNG/SVG, layar penuh, rumus inline, ringkasan teks, dan toggle **Tabel Data** aksesibel.
- **Anti-Slop**: Zero emoji sebagai ikon UI (gunakan `lucide-react`), zero `border-l-4` stripe dekoratif, zero pill `rounded-full` pada metadata statis, zero `animate-pulse` di luar loading skeleton / progress bar aktif, zero `window.alert`/`window.confirm`/`window.open`.
- **Runtime & Keamanan**: Server dev berjalan pada port `3000` dengan `ws: false, hmr: false` (mencegah konflik port `24678`). Semua pemanggilan Gemini AI wajib lewat server proxy `/api/*`. Dilarang menaruh kredensial di kode klien atau bukti audit tanpa sensor (`secretRedactor`).

## 4. Perintah Verifikasi Standar
```bash
npm run build      # Vite production build
npm run lint       # TypeScript strict check (tsc --noEmit)
npm test           # Vitest suite (19 test files / 119+ tests)
```
