# Page Override Spec — Executive & Analytical Dashboards (14 Views)

> Mewarisi `/design-system/ctms-enterprise/MASTER.md`. Berlaku untuk 14 dashboard visual Apache ECharts 6 (`ExecutiveOverviewVisual`, `CashPositionVisual`, `CashFlowVisual`, `WorkingCapitalVisual`, `BudgetVisual`, `TreasuryDebtVisual`, `RiskEwsVisual`, `MacroVisual`, `ProfitabilityVisual`, `ConsolidationVisual`, `FinancialRatiosVisual`, `ScenarioVisual`, `IndustryVisual`, `AiInsightsVisual`).

## 1. Tujuan & Hierarki Informasi
- **Zona A (Atas — *Above the Fold*)**: `DashboardHeaderBar` (judul `h1`, tombol favorit `aria-pressed`, metadata *data engine*, aksi `Layout`, `CSV | Excel | PDF`, dan tautan ke modul operasional terkait).
- **Zona B (Strip KPI)**: Grid `grid-cols-1 sm:grid-cols-2 xl:grid-cols-4` berisi `ExecKpiCard` (`font-mono text-[20px] tabular-nums`, delta dengan ikon arah, sparkline opsional `28px`, tombol info rumus berlabel aksesibel).
- **Zona C (Cross-Filter Banner)**: Hanya muncul saat pengguna mengklik elemen grafik; menyediakan tombol hapus per kunci dan `Reset Filter`.
- **Zona D (Canvas Grafik 12-Kolom)**: `EChartCard` (`col-span-12 lg:col-span-4 | 6 | 8 | 12` via `widgetSpanClass`), tinggi default `290px`, mendukung ekspor PNG/SVG, mode layar penuh (`Escape` untuk menutup), ringkasan teks, rumus inline, dan **toggle Tabel Data aksesibel**.
- **Zona E (Executive Insights Panel)**: Daftar temuan otomatis terurut keparahan dengan klik langsung ke dashboard terkait.

## 2. Aturan Data Tag & Kejujuran Visual
- Setiap grafik menandai sifat datanya tanpa *pill enclosure* dan tanpa teriakan `uppercase`: `· Data Aktual`, `· Data Pasar`, `· Proyeksi`, `· Simulasi`, atau `· Interpretasi AI`.
- Warna kontras pada teks tag di light & dark mode wajib memenuhi AA (≥ 4.5:1).
- Mode luring (`!isOnline`) menonaktifkan tombol simulasi/mutasi dengan banner peringatan kontras tinggi.

## 3. Aksesibilitas Grafik
- Setiap `EChartCard` menyediakan tombol toggle `Tabel Data` untuk menampilkan data kategori × seri numerik secara tabular.
- Seluruh tombol ikon toolbar memiliki `aria-label` eksplisit dan `aria-pressed` untuk tombol state (*Formula*, *Tabel Data*, *Ringkasan*).
- Modal layar penuh menggunakan `role="dialog"`, `aria-modal="true"`, tutup via `Escape`, dan klik pada backdrop luar.
