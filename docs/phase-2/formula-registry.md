# Financial Formula Registry (Phase 1 + Phase 2)

`src/lib/financial-engine/registry.ts` mendefinisikan formula terversioning (v1.0.0 & v2.0.0) dengan struktur `id`, `version`, `category`, `mathematicalFormula`, `inputs`, `emptyDataBehavior`, dan `assumptionsAndLimitations`.

## 1. Registry Formula Inti (Phase 1 — v1.0.0)
1. `TOTAL_CASH`: `Cash on Hand + Bank Balance`
2. `AVAILABLE_CASH`: `Total Cash - Restricted Cash - Blocked Cash`
3. `EXCESS_CASH`: `Available Cash - Minimum Operating Cash`
4. `CASH_POSITION_GAP`: `Available Cash - Required Liquidity`
5. `NET_CASH_FLOW`: `Total Cash Inflow - Total Cash Outflow; Ending Cash = Beginning + Net CF`
6. `OCF_DIRECT`: `Operating Cash Receipts - Operating Cash Payments`
7. `OCF_INDIRECT`: `Net Income + Non-cash Expenses - Non-cash Gains - Change in Operating Working Capital`
8. `WORKING_CAPITAL_CYCLE`: `DSO`, `DPO`, `DIO`, `CCC = DIO + DSO - DPO`
9. `NET_WORKING_CAPITAL`: `CA - CL` & `Operating NWC = AR + Inv - AP`
10. `TREASURY_INTEREST`: `Principal * Annual Rate * (Days / Basis)`
11. `DEBT_METRICS`: `WAvg Rate`, `Net Debt`, `Debt/Equity`, `Debt/EBITDA`, `Interest Coverage`, `DSCR`
12. `PROFITABILITY_RATIOS`: `Gross Profit`, `EBITDA`, `Margins`, `FCF = OCF - CAPEX`, `ROIC = NOPAT / Avg Invested Capital`
13. `LIQUIDITY_RUNWAY`: `Current Ratio`, `Quick Ratio`, `Cash Ratio`, `Cash Runway`
14. `BUDGET_VARIANCE`: `Actual - Budget` beserta sifat akun `Favorable` / `Unfavorable`
15. `FX_EXPOSURE`: `(Foreign Assets - Foreign Liabilities) * Exchange Rate Change`
16. `BREAK_EVEN`: `BE Qty = Fixed Cost / (Price - Var Cost)` & `BE Rev = Fixed Cost / CM Ratio`
17. `FINANCIAL_HEALTH_SCORE`: Skor komposit berbobot v1 (`0.25*Liq + 0.20*Prof + 0.20*Lev + 0.20*CF + 0.15*WC`)
18. `MACRO_IMPACT_SCORE`: Skor dampak risiko makro eksternal 0–100

## 2. Registry Formula Phase 2 (v2.0.0)
19. `LOAN_AMORTIZATION`: 5 metode amortisasi (`EQUAL_PRINCIPAL`, `ANNUITY`, `BULLET`, `INTEREST_ONLY`, `CUSTOM`) + grace period + Debt Roll-Forward.
20. `DEPOSIT_COMPOUND_MATURITY`: Bunga deposito `SIMPLE`/`MONTHLY`/`QUARTERLY`/`ANNUAL`, pajak final (default 20%), penalti pencairan dini.
21. `AR_AP_AGING`: 6-bucket keterlambatan berbasis `referenceDate` (`Current <=0`, `1-30`, `31-60`, `61-90`, `91-120`, `>120`).
22. `COLLECTION_FORECAST`: `Clamp(Outstanding * Probability + ManualAdjustment, 0, Outstanding)` per skenario kasus.
23. `INVENTORY_FIFO_AVG`: Valuasi persediaan & COGS lapis FIFO dan Weighted Average dengan deteksi kekurangan stok terjaga.
24. `WORKING_CAPITAL_REQUIREMENT`: Target NWC = `AR_Target + Inv_Target - AP_Target` & Incremental NWC vs periode sebelumnya.
25. `THIRTEEN_WEEK_FORECAST`: Proyeksi 13 minggu Direct + rekonsiliasi Indirect OCF (`RECONCILED` / `VARIANCE_DETECTED`).
26. `SENSITIVITY_STRESS_MATRIX`: Simulasi elastisitas 1D/2D maksimal 7x7 = 49 kombinasi + deteksi `shortfallPeriod`.
27. `FINANCIAL_HEALTH_SCORE_V2`: Skor terkalibrasi ambang batas industri (`industry_thresholds`) beserta normalisasi ulang bila ada data `null`.
