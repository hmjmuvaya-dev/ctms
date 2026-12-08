# Dokumentasi Formula: Direct Cash Flow Engine

Implementasi: `src/lib/financial-engine/cash-flow.ts` (`calculateDirectCashFlowReport`).

## 1. Cakupan Transaksi
- Hanya transaksi berstatus **`APPROVED`** dalam rentang `[startDate, endDate]` yang dihitung.
- Opsi `excludeIntercompany = true` menyaring transaksi intercompany (`is_intercompany = 1`) saat laporan konsolidasi grup dibuat.

## 2. Pengelompokan Kategori Arus Kas
1. **Operating Cash Flow (`OPERATING`)**: `CUSTOMER_COLLECTION`, `SUPPLIER_PAYMENT`, `PAYROLL`, `OPERATING_EXPENSE`, `TAX_PAYMENT`, `OTHER_OPERATING`.
2. **Investing Cash Flow (`INVESTING`)**: `CAPEX`, `ASSET_SALE`, `INVESTMENT_PURCHASE`, `INVESTMENT_REDEMPTION`.
3. **Financing Cash Flow (`FINANCING`)**: `LOAN_PROCEEDS`, `PRINCIPAL_REPAYMENT`, `INTEREST_PAYMENT`, `EQUITY_INJECTION`, `DIVIDEND_PAYMENT`.

## 3. Invariant Rekonsiliasi
- $\text{Net Operating Cash Flow} = \text{Operating Inflows} - \text{Operating Outflows}$
- $\text{Net Investing Cash Flow} = \text{Investing Inflows} - \text{Investing Outflows}$
- $\text{Net Financing Cash Flow} = \text{Financing Inflows} - \text{Financing Outflows}$
- $\text{Net Cash Flow} = \text{Net Operating} + \text{Net Investing} + \text{Net Financing} = \text{Total Inflow} - \text{Total Outflow}$
- $\text{Ending Cash} = \text{Beginning Cash} + \text{Net Cash Flow}$

## 4. Grouping & Drill-Down
- Mendukung grouping **`DAILY`** (`YYYY-MM-DD`), **`WEEKLY`** (`YYYY-Www`), dan **`MONTHLY`** (`YYYY-MM`).
- Setiap baris seksi dan baris periode menyertakan `transactionIds[]` agar pengguna dapat menelusuri transaksi sumber secara transparan.
