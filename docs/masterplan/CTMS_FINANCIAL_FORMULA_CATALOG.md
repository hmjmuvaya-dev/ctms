# CTMS Enterprise — Governed Financial Formula Catalog

- **Last Verified Against Repository:** 2026-12-08
- **Source of Truth:** `src/lib/financial-engine/registry.ts`
- **Registered Formulas:** 31
- **Arithmetic Engine:** `Decimal.js` (arbitrary precision, ROUND_HALF_UP, zero floating-point rounding drift)
- **Rupiah Presentation Standard:** **EYD V** (`Rp1.500.000`, `-Rp1.250.000`, `Rp0`, compact `Rp2,50 M` / `Rp1,20 T`, no space after `Rp`, no period after `Rp`).

## 1. Quick Index
| # | Code | Name | Category | Unit |
| ---: | --- | --- | --- | --- |
| 1 | `TOTAL_CASH` | Total Cash | CASH_POSITION | - |
| 2 | `AVAILABLE_CASH` | Available Cash | CASH_POSITION | - |
| 3 | `EXCESS_CASH` | Excess Cash | CASH_POSITION | - |
| 4 | `CASH_POSITION_GAP` | Cash Position Gap | CASH_POSITION | - |
| 5 | `NET_CASH_FLOW` | Net Cash Flow & Ending Cash | CASH_FLOW | - |
| 6 | `OCF_DIRECT` | Operating Cash Flow (Direct Method) | CASH_FLOW | - |
| 7 | `OCF_INDIRECT` | Operating Cash Flow (Indirect Method) | CASH_FLOW | - |
| 8 | `WORKING_CAPITAL_CYCLE` | DSO, DPO, DIO & Cash Conversion Cycle | WORKING_CAPITAL | - |
| 9 | `NET_WORKING_CAPITAL` | Net Working Capital & Operating NWC | WORKING_CAPITAL | - |
| 10 | `TREASURY_INTEREST` | Interest Income & Interest Expense | TREASURY_DEBT | - |
| 11 | `DEBT_METRICS` | Net Debt, WAvg Rate, Leverage & DSCR | TREASURY_DEBT | - |
| 12 | `PROFITABILITY_RATIOS` | Gross Profit, EBITDA, Margins, FCF & ROIC | PROFITABILITY | - |
| 13 | `LIQUIDITY_RUNWAY` | Current, Quick, Cash Ratio & Cash Runway | LIQUIDITY | - |
| 14 | `BUDGET_VARIANCE` | Budget Variance & Favorability | BUDGET_VARIANCE | - |
| 15 | `FX_EXPOSURE` | FX Exposure & FX Impact | FOREIGN_EXCHANGE | - |
| 16 | `BREAK_EVEN` | Break-even Quantity & Revenue | BREAK_EVEN | - |
| 17 | `FINANCIAL_HEALTH_SCORE` | Configurable Financial Health Score | FINANCIAL_HEALTH | - |
| 18 | `MACRO_IMPACT_SCORE` | Macro Impact Score & Exposure Estimate | MACRO_SCORING | - |
| 19 | `LOAN_AMORTIZATION` | Loan Amortization & Debt Roll-Forward | TREASURY_DEBT | - |
| 20 | `DEPOSIT_COMPOUND_MATURITY` | Deposit Yield, Tax & Early Redemption | TREASURY_DEBT | - |
| 21 | `AR_AP_AGING` | Reference-Date AR/AP Aging Buckets | WORKING_CAPITAL | - |
| 22 | `COLLECTION_FORECAST` | Weighted AR Collection Forecast | WORKING_CAPITAL | - |
| 23 | `INVENTORY_FIFO_AVG` | Inventory Valuation (FIFO & Weighted Average) | WORKING_CAPITAL | - |
| 24 | `WORKING_CAPITAL_REQUIREMENT` | Working Capital Requirement & Incremental NWC | WORKING_CAPITAL | - |
| 25 | `THIRTEEN_WEEK_FORECAST` | 13-Week & Hybrid Direct+Indirect Cash Forecast | CASH_FLOW | - |
| 26 | `SENSITIVITY_STRESS_MATRIX` | Bounded 1D/2D Sensitivity & Liquidity Stress Engine | FINANCIAL_HEALTH | - |
| 27 | `FINANCIAL_HEALTH_SCORE_V2` | Industry-Calibrated Financial Health Score v2 | FINANCIAL_HEALTH | - |
| 28 | `COMPREHENSIVE_RATIOS_16` | Comprehensive Financial Ratios Engine (16 Ratios) | SOLVENCY | - |
| 29 | `STRESS_TEST_ENGINE_12` | Multi-Factor Liquidity & Solvency Stress Engine (12 Scenarios) | SENSITIVITY_STRESS | - |
| 30 | `COMMODITY_NET_EXPOSURE` | Non-Overlapping Commodity Net Exposure & Sensitivity | COMMODITY_EXPOSURE | - |
| 31 | `FOUR_DOMAIN_SENSITIVITY` | Unified 4-Domain Sensitivity Engine (FX, Interest Rate, Commodity, Inflation) | SENSITIVITY_STRESS | - |

## 2. Detailed Formula Definitions

### 1. `TOTAL_CASH` — Total Cash
- **Category:** CASH_POSITION
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Menjumlahkan kas di tangan dan saldo seluruh rekening bank aktif setelah konversi mata uang eksplisit.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 2. `AVAILABLE_CASH` — Available Cash
- **Category:** CASH_POSITION
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Kas yang benar-benar dapat digunakan untuk operasional setelah dikurangi kas terbatas dan kas terblokir.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 3. `EXCESS_CASH` — Excess Cash
- **Category:** CASH_POSITION
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Kelebihan likuiditas di atas batas kas operasional minimum perusahaan.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 4. `CASH_POSITION_GAP` — Cash Position Gap
- **Category:** CASH_POSITION
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Selisih antara kas tersedia dan kebutuhan likuiditas jangka pendek (kewajiban jatuh tempo & komitmen).
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 5. `NET_CASH_FLOW` — Net Cash Flow & Ending Cash
- **Category:** CASH_FLOW
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Arus kas bersih periode berjalan dan posisi saldo kas akhir.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 6. `OCF_DIRECT` — Operating Cash Flow (Direct Method)
- **Category:** CASH_FLOW
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Arus kas operasi dari penerimaan kas operasional dikurangi pengeluaran kas operasional.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 7. `OCF_INDIRECT` — Operating Cash Flow (Indirect Method)
- **Category:** CASH_FLOW
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Rekonsiliasi laba bersih dengan penyesuaian pos non-kas dan perubahan modal kerja operasional.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 8. `WORKING_CAPITAL_CYCLE` — DSO, DPO, DIO & Cash Conversion Cycle
- **Category:** WORKING_CAPITAL
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Siklus konversi kas berdasarkan perputaran piutang, persediaan, dan utang dagang.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 9. `NET_WORKING_CAPITAL` — Net Working Capital & Operating NWC
- **Category:** WORKING_CAPITAL
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Selisih aset lancar dan liabilitas jangka pendek, serta modal kerja operasional inti.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 10. `TREASURY_INTEREST` — Interest Income & Interest Expense
- **Category:** TREASURY_DEBT
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Perhitungan akrual bunga deposito/investasi dan beban bunga pinjaman sesuai day count basis.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 11. `DEBT_METRICS` — Net Debt, WAvg Rate, Leverage & DSCR
- **Category:** TREASURY_DEBT
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Posisi utang bersih, suku bunga rata-rata tertimbang, Debt/Equity, Debt/EBITDA, Interest Coverage, dan DSCR.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 12. `PROFITABILITY_RATIOS` — Gross Profit, EBITDA, Margins, FCF & ROIC
- **Category:** PROFITABILITY
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Indikator profitabilitas inti, arus kas bebas, dan imbal hasil modal terinvestasi.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 13. `LIQUIDITY_RUNWAY` — Current, Quick, Cash Ratio & Cash Runway
- **Category:** LIQUIDITY
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Rasio likuiditas neraca dan ketahanan kas bulanan saat terjadi net cash burn.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 14. `BUDGET_VARIANCE` — Budget Variance & Favorability
- **Category:** BUDGET_VARIANCE
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Selisih aktual terhadap anggaran dengan penentuan Favorable/Unfavorable sesuai sifat akun.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 15. `FX_EXPOSURE` — FX Exposure & FX Impact
- **Category:** FOREIGN_EXCHANGE
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Posisi aset dikurangi liabilitas mata uang asing dan dampak perubahan kurs.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 16. `BREAK_EVEN` — Break-even Quantity & Revenue
- **Category:** BREAK_EVEN
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Titik impas kuantitas dan pendapatan berdasarkan margin kontribusi.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 17. `FINANCIAL_HEALTH_SCORE` — Configurable Financial Health Score
- **Category:** FINANCIAL_HEALTH
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Skor komposit terstruktur berbobot (Likuiditas 25%, Profitabilitas 20%, Leverage 20%, Cash Flow 20%, Modal Kerja 15%).
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 18. `MACRO_IMPACT_SCORE` — Macro Impact Score & Exposure Estimate
- **Category:** MACRO_SCORING
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Penilaian dampak informasi makro eksternal berbobot (Exposure 25%, Probability 20%, Severity 20%, Urgency 10%, Duration 10%, Industry Relevance 15%).
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 19. `LOAN_AMORTIZATION` — Loan Amortization & Debt Roll-Forward
- **Category:** TREASURY_DEBT
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Jadwal angsuran pinjaman (Equal Principal, Annuity, Bullet, Interest-Only, Custom) beserta grace period dan roll-forward saldo utang.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 20. `DEPOSIT_COMPOUND_MATURITY` — Deposit Yield, Tax & Early Redemption
- **Category:** TREASURY_DEBT
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Proyeksi bunga deposito bruto/neto setelah pajak dengan opsi simple atau compound serta simulasi penalti pencairan dini.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 21. `AR_AP_AGING` — Reference-Date AR/AP Aging Buckets
- **Category:** WORKING_CAPITAL
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Pengelompokan saldo faktur belum lunas per bucket hari keterlambatan terhadap referenceDate.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 22. `COLLECTION_FORECAST` — Weighted AR Collection Forecast
- **Category:** WORKING_CAPITAL
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Proyeksi kas masuk penagihan piutang berdasarkan outstanding dikalikan probabilitas historis dan penyesuaian skenario.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 23. `INVENTORY_FIFO_AVG` — Inventory Valuation (FIFO & Weighted Average)
- **Category:** WORKING_CAPITAL
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Penilaian persediaan dan HPP (COGS) terpisah berdasarkan kronologi pergerakan stok FIFO atau biaya rata-rata tertimbang.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 24. `WORKING_CAPITAL_REQUIREMENT` — Working Capital Requirement & Incremental NWC
- **Category:** WORKING_CAPITAL
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Estimasi kebutuhan modal kerja dari proyeksi penjualan dan target hari perputaran (DSO, DIO, DPO).
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 25. `THIRTEEN_WEEK_FORECAST` — 13-Week & Hybrid Direct+Indirect Cash Forecast
- **Category:** CASH_FLOW
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Proyeksi arus kas 13 minggu bergulir yang menggabungkan penerimaan AR, pembayaran AP, jadwal utang, deposito, CAPEX, OPEX, dan rekonsiliasi Indirect.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 26. `SENSITIVITY_STRESS_MATRIX` — Bounded 1D/2D Sensitivity & Liquidity Stress Engine
- **Category:** FINANCIAL_HEALTH
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Simulasi terukur (maks 49 titik 7x7) perubahan 1 atau 2 driver terhadap Ending Cash, Minimum Cash, EBITDA, dan Shortfall Period.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 27. `FINANCIAL_HEALTH_SCORE_V2` — Industry-Calibrated Financial Health Score v2
- **Category:** FINANCIAL_HEALTH
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Penilaian kesehatan finansial 0-100 terkalibrasi ambang batas industri dengan normalisasi eksplisit per komponen.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 28. `COMPREHENSIVE_RATIOS_16` — Comprehensive Financial Ratios Engine (16 Ratios)
- **Category:** SOLVENCY
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Menghitung 16 rasio Likuiditas, Solvabilitas, Profitabilitas, dan Efisiensi menggunakan average balance bila saldo awal tersedia serta penangan N/A eksplisit.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 29. `STRESS_TEST_ENGINE_12` — Multi-Factor Liquidity & Solvency Stress Engine (12 Scenarios)
- **Category:** SENSITIVITY_STRESS
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Menguji 12 skenario guncangan terstruktur terhadap EBITDA, Kas Akhir, Liquidity Gap, Cash Runway, dan Rasio Keuangan.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 30. `COMMODITY_NET_EXPOSURE` — Non-Overlapping Commodity Net Exposure & Sensitivity
- **Category:** COMMODITY_EXPOSURE
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Menghitung eksposur bersih komoditas dengan memisahkan Physical, Contracted, Forecast, dan Hedged tanpa penjumlahan ganda.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.


### 31. `FOUR_DOMAIN_SENSITIVITY` — Unified 4-Domain Sensitivity Engine (FX, Interest Rate, Commodity, Inflation)
- **Category:** SENSITIVITY_STRESS
- **Unit / Format:** Decimal
- **Expression:** `N/A`
- **Description:** Menghasilkan estimasi dampak perubahan kurs, suku bunga floating, harga komoditas, dan inflasi dengan disclaimer ESTIMATE_ONLY.
- **Zero / Edge-Case Guard:** Protected against division-by-zero via Decimal.js guard returning null / N/A.
