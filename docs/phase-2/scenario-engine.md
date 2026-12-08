# Scenario Modeling, Sensitivity Matrix & Liquidity Stress Engine

## 1. Eksekusi Skenario Server-Side (`scenarioEngine`)
Seluruh skenario (`BASE`, `OPTIMISTIC`, `PESSIMISTIC`, `STRESS`, `CUSTOM`) dijalankan di sisi server melalui `executeAndPersistScenarioRun` (`POST /api/phase2/scenarios/execute`):
- Menggunakan `buildBaseScenarioSimulationInput` yang menarik baseline aktual perusahaan dari saldo bank, laporan laba rugi/neraca (`financial_statement_inputs`), fasilitas utang, serta proyeksi 12 bulan ke depan.
- Hasil lengkap disimpan pada `scenario_calculation_runs` (status `COMPLETED` / `FAILED`), `scenario_results` (ending cash, minimum cash, liquidity gap, EBITDA, Net Income, OCF, FCF, CCC, cash runway, series 12 bulan), serta `scenario_versions` dan `scenario_assumptions`.

## 2. Bounded Sensitivity Matrix (`runSensitivityMatrix`)
- Endpoint: `POST /api/phase2/scenarios/sensitivity` (`executeAndPersistSensitivityRun`).
- Mendukung mode `ONE_VARIABLE`, `TWO_VARIABLE`, dan `STRESS_TEST`.
- Variabel driver terstandarisasi pada `scenario_variables`: `revenueGrowthPct`, `cogsPct`, `dsoDays`, `dpoDays`, `dioDays`, `interestRateShockBps`, `fxShockPct`.
- **Pengaman Komputasi**: Dimensi matriks dibatasi ketat maksimal **7 x 7 = 49 kombinasi** (`xValues.length <= 7`, `yValues.length <= 7`, constraint SQL `CHECK (combination_count <= 49)`).
- Setiap titik hasil menyimpan `ending_cash`, `minimum_cash`, `liquidity_gap`, `ebitda`, `net_income`, `debt_service`, `working_capital`, dan identifikasi periode defisit pertama (`shortfall_period`) ke `scenario_sensitivity_results`.

## 3. Antarmuka Planning & Scenarios
- `PlanningAndScenariosView.tsx` menampilkan matriks sensitivitas 2-variabel interaktif dari server dengan highlight visual tegas untuk sel yang mengalami pelanggaran cadangan kas minimum / shortfall.
- Laporan resmi dapat digenerate lewat `SCENARIO_COMPARISON` dan `LIQUIDITY_STRESS_REPORT`.
