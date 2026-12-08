# Industry Templates & Driver-Based Intelligence Engine

## 1. Arsitektur 16+ Sektor Industri
Template industri dikonfigurasi secara formal pada `src/config/industryTemplates.ts` dan direplikasi di tabel SQLite (`0008_phase2_industry_scenario_analytics_rbac.sql`) serta PostgreSQL (`0025_phase2_industry_scenarios.sql`):
- Tabel katalog & tata kelola: `industries`, `industry_templates`, `industry_kpi_definitions`, `industry_assumptions`, `industry_thresholds`, `company_industry_assignments`, `industry_forecast_drivers`.
- Mencakup sektor utama: `MANUFACTURING`, `FNB`, `RETAIL`, `DISTRIBUTION`, `CONSTRUCTION`, `EPC`, `LOGISTICS`, `PROPERTY_REAL_ESTATE`, `MINING`, `OIL_GAS`, `PLANTATION_AGRI`, `HEALTHCARE`, `SAAS_TECH`, `EDUCATION`, `HOSPITALITY`, `TRADING_EXPORT_IMPORT`, serta sektor turunan korporasi Indonesia.

## 2. Profil Driver & Evaluasi KPI Real-Time (`evaluateIndustryKpis`)
- Setiap template mendefinisikan:
  - `revenueDrivers`, `costDrivers`, `workingCapitalDrivers`, `treasuryDrivers`, `riskIndicators`.
  - KPI formal dengan `benchmarkTarget`, `alertThreshold`, dan `direction` (`HIGHER_BETTER` atau `LOWER_BETTER`).
  - Asumsi proyeksi default (`revenueGrowthPct`, `cogsPct`, `opexPctOfRevenue`, `dsoDays`, `dpoDays`, `dioDays`, `capexPctOfRevenue`).
- Status evaluasi KPI per perusahaan diklasifikasikan secara ketat (`ON_TRACK`, `WATCH`, `ALERT`, atau `DATA_MISSING` apabila driver belum diisi sehingga tidak pernah memalsukan nilai).

## 3. Break-Even & Financial Health Score v2
- `IndustryTemplatesView.tsx` menyediakan penyesuaian template perusahaan dan input custom driver (`POST /api/phase2/industries/company/drivers`) yang tersimpan ke `company_industry_assignments` & `companies.industry_code`.
- Kalkulator **Break-Even Quantity & Revenue** menghitung titik impas secara deterministik dan menolak margin kontribusi `<= 0`.
- Laporan `INDUSTRY_KPI_REPORT` merangkum perbandingan driver aktual vs benchmark per perusahaan.
