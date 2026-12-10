# CTMS Enterprise — Financial Formula Validation & Golden Test Report

**Tanggal Validasi:** 2026-12-08  
**Total Formula Terdaftar:** **31** (`src/lib/financial-engine/registry.ts`)  
**Formula Interaktif di Formula Laboratory:** **21** formula skalar + metadata lengkap untuk seluruh **31** formula  
**Status:** Verified (`Decimal.js`, zero `eval()`, `ROUND_HALF_UP`)

## 1. Katalog 31 Formula Terverifikasi
| # | ID Formula | Nama | Versi | Kategori | Unit Output | Kebijakan Pembulatan |
| ---: | :--- | :--- | :---: | :--- | :--- | :--- |
| 1 | `TOTAL_CASH` | Total Cash | `1.0.0` | CASH_POSITION | Currency | ROUND_HALF_UP |
| 2 | `AVAILABLE_CASH` | Available Cash | `1.0.0` | CASH_POSITION | Currency | ROUND_HALF_UP |
| 3 | `EXCESS_CASH` | Excess Cash | `1.0.0` | CASH_POSITION | Currency | ROUND_HALF_UP |
| 4 | `CASH_POSITION_GAP` | Cash Position Gap | `1.0.0` | CASH_POSITION | Currency | ROUND_HALF_UP |
| 5 | `NET_CASH_FLOW` | Net Cash Flow & Ending Cash | `1.0.0` | CASH_FLOW | Currency | ROUND_HALF_UP |
| 6 | `OCF_DIRECT` | Operating Cash Flow (Direct Method) | `1.0.0` | CASH_FLOW | Currency | ROUND_HALF_UP |
| 7 | `OCF_INDIRECT` | Operating Cash Flow (Indirect Method) | `1.0.0` | CASH_FLOW | Currency | ROUND_HALF_UP |
| 8 | `WORKING_CAPITAL_CYCLE` | DSO, DPO, DIO & Cash Conversion Cycle | `1.0.0` | WORKING_CAPITAL | Hari | ROUND_HALF_UP |
| 9 | `NET_WORKING_CAPITAL` | Net Working Capital & Operating NWC | `1.0.0` | WORKING_CAPITAL | Currency | ROUND_HALF_UP |
| 10 | `TREASURY_INTEREST` | Interest Income & Interest Expense | `1.0.0` | TREASURY_DEBT | Currency | ROUND_HALF_UP |
| 11 | `DEBT_METRICS` | Net Debt, WAvg Rate, Leverage & DSCR | `1.0.0` | TREASURY_DEBT | Currency / Rasio (x) / % | ROUND_HALF_UP |
| 12 | `PROFITABILITY_RATIOS` | Gross Profit, EBITDA, Margins, FCF & ROIC | `1.0.0` | PROFITABILITY | Currency / % | ROUND_HALF_UP |
| 13 | `LIQUIDITY_RUNWAY` | Current, Quick, Cash Ratio & Cash Runway | `1.0.0` | LIQUIDITY | Rasio (x) / Bulan | ROUND_HALF_UP |
| 14 | `BUDGET_VARIANCE` | Budget Variance & Favorability | `1.0.0` | BUDGET_VARIANCE | Currency / % | ROUND_HALF_UP |
| 15 | `FX_EXPOSURE` | FX Exposure & FX Impact | `1.0.0` | FOREIGN_EXCHANGE | Foreign Currency / Reporting Currency | ROUND_HALF_UP |
| 16 | `BREAK_EVEN` | Break-even Quantity & Revenue | `1.0.0` | BREAK_EVEN | Unit / Currency | ROUND_HALF_UP |
| 17 | `FINANCIAL_HEALTH_SCORE` | Configurable Financial Health Score | `1.0.0` | FINANCIAL_HEALTH | Skor 0–100 (Dengan Bobot & Batasan) | ROUND_HALF_UP |
| 18 | `MACRO_IMPACT_SCORE` | Macro Impact Score & Exposure Estimate | `1.0.0` | MACRO_SCORING | Skor 0–100 & Estimasi Dampak Currency | ROUND_HALF_UP |
| 19 | `LOAN_AMORTIZATION` | Loan Amortization & Debt Roll-Forward | `2.0.0` | TREASURY_DEBT | Currency Schedule | ROUND_HALF_UP |
| 20 | `DEPOSIT_COMPOUND_MATURITY` | Deposit Yield, Tax & Early Redemption | `2.0.0` | TREASURY_DEBT | Currency | ROUND_HALF_UP |
| 21 | `AR_AP_AGING` | Reference-Date AR/AP Aging Buckets | `2.0.0` | WORKING_CAPITAL | Currency per Bucket | ROUND_HALF_UP |
| 22 | `COLLECTION_FORECAST` | Weighted AR Collection Forecast | `2.0.0` | WORKING_CAPITAL | Currency | ROUND_HALF_UP |
| 23 | `INVENTORY_FIFO_AVG` | Inventory Valuation (FIFO & Weighted Average) | `2.0.0` | WORKING_CAPITAL | Quantity & Currency | ROUND_HALF_UP |
| 24 | `WORKING_CAPITAL_REQUIREMENT` | Working Capital Requirement & Incremental NWC | `2.0.0` | WORKING_CAPITAL | Currency | ROUND_HALF_UP |
| 25 | `THIRTEEN_WEEK_FORECAST` | 13-Week & Hybrid Direct+Indirect Cash Forecast | `2.0.0` | CASH_FLOW | Currency Timeline | ROUND_HALF_UP |
| 26 | `SENSITIVITY_STRESS_MATRIX` | Bounded 1D/2D Sensitivity & Liquidity Stress Engine | `2.0.0` | FINANCIAL_HEALTH | Matrix Currency & Shortfall Period | ROUND_HALF_UP |
| 27 | `FINANCIAL_HEALTH_SCORE_V2` | Industry-Calibrated Financial Health Score v2 | `2.0.0` | FINANCIAL_HEALTH | Skor 0–100 + Grade + Limitations | ROUND_HALF_UP |
| 28 | `COMPREHENSIVE_RATIOS_16` | Comprehensive Financial Ratios Engine (16 Ratios) | `3.0.0` | SOLVENCY | Rasio (x) / Persentase (%) | ROUND_HALF_UP |
| 29 | `STRESS_TEST_ENGINE_12` | Multi-Factor Liquidity & Solvency Stress Engine (12 Scenarios) | `3.0.0` | SENSITIVITY_STRESS | Currency / Bulan / Severity | ROUND_HALF_UP |
| 30 | `COMMODITY_NET_EXPOSURE` | Non-Overlapping Commodity Net Exposure & Sensitivity | `4.0.0` | COMMODITY_EXPOSURE | Volume Unit / Reporting Currency | ROUND_HALF_UP |
| 31 | `FOUR_DOMAIN_SENSITIVITY` | Unified 4-Domain Sensitivity Engine (FX, Interest Rate, Commodity, Inflation) | `4.0.0` | SENSITIVITY_STRESS | Reporting Currency (Estimate Only) | ROUND_HALF_UP |

## 2. Ringkasan *Golden Test Cases* Terverifikasi (`src/tests/financialIntelligenceAndGolden.test.ts`)
| Kasus Uji | Input Kunci | Output Terverifikasi | Status |
| :--- | :--- | :--- | :---: |
| Nominal IDR Sangat Besar (> batas presisi float) | `999999999999999.25 + 0.75` | `1000000000000000.00` (varians `0.00`) | **PASSED** |
| Deteksi Varians Expected vs Actual | `AVAILABLE_CASH` actual 17M vs expected 16,5M | Varians `500000000.00`, status `VARIANCE` | **PASSED** |
| Penyebut Nol — CCC | `WORKING_CAPITAL_CYCLE` dengan `creditSales = 0` | `EDGE_GUARD`, tanpa `NaN`/`Infinity` | **PASSED** |
| Margin Kontribusi ≤ 0 — Break Even | `sellingPrice = 100000`, `variableCost = 120000` | `EDGE_GUARD`, output `0.00` | **PASSED** |
| Basis Hari Nol — Bunga Treasury | `TREASURY_INTEREST` dengan `dayCountBasis = 0` | `EDGE_GUARD`, output `0.00` | **PASSED** |
| Saldo Negatif / Defisit Buffer | `EXCESS_CASH` (3,5M − 5M) & `CASH_POSITION_GAP` | `-1500000000.00` (`DEFISIT_BUFFER`) & `-2500000000.00` (`SHORTFALL`) | **PASSED** |
| Tahun Kabisat (366/366) & Pasar Uang (90/360) | 10M @ 9% (366/366) & 10M @ 6% (90/360) | `900000000.00` & `150000000.00` | **PASSED** |
| Jatuh Tempo Deposito + PPh Final 20% | 5M @ 6%, 180/360, pajak 20% | Bruto 150M · Pajak 30M · Neto 120M · Total `5120000000.00` | **PASSED** |
| Format Rupiah EYD V | `1500000`, `-1250000`, `0`, `999999999999999` | `Rp1.500.000`, `-Rp1.250.000`, `Rp0`, `Rp999.999.999.999.999` | **PASSED** |
| Persistensi Bukti Audit | `persistEvidence: true` | Tercatat di `formula_lab_runs` & `audit_logs` | **PASSED** |
