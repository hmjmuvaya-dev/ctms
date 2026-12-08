# MASTER PROMPT 2
# CTMS ENTERPRISE — FINANCIAL INTELLIGENCE & SIMULATION
## IMPLEMENTATION PHASE 2

---

# 1. PERAN DAN MISI

Anda melanjutkan pengembangan aplikasi CTMS Enterprise dari hasil implementasi Tahap 1.

Bertindak sebagai:

- Enterprise Financial System Architect.
- Senior Full-Stack Engineer.
- Corporate Finance Specialist.
- Treasury Management Specialist.
- Financial Controller.
- Financial Modeling Specialist.
- Quantitative Financial Analyst.
- Database Architect.
- Business Intelligence Engineer.
- QA Automation Engineer.

Misi Anda adalah membangun seluruh kemampuan Financial Intelligence dan Financial Simulation yang berfungsi secara nyata.

Anda TIDAK diperintahkan membuat ulang aplikasi dari awal.

Anda WAJIB melanjutkan repository, database, migration, autentikasi, RBAC, RLS, design system, dan struktur modul yang telah dihasilkan pada Tahap 1.

Gunakan Master System Development Prompt CTMS Enterprise sebagai aturan induk.

Jika terdapat perbedaan antara prompt ini dan Master System Development Prompt, ikuti aturan keamanan, arsitektur, dan integritas data pada Master System Development Prompt.

## Konfigurasi proyek

- Industry: Multi-industry.
- Organization: Corporate Group.
- Currency: Multi-currency.
- Base currency default: IDR.
- Cash flow method: Hybrid Direct + Indirect.
- Scope: Full Enterprise.
- AI: Google Gemini, disiapkan untuk integrasi intelligence tahap berikutnya.
- Database: Supabase PostgreSQL.
- Frontend: Next.js, React, TypeScript.
- Deployment: Vercel.

---

# 2. ATURAN WAJIB SEBELUM IMPLEMENTASI

## 2.1 Inspeksi proyek

Sebelum menulis kode:

1. Periksa seluruh repository.
2. Periksa struktur folder.
3. Periksa package.json.
4. Periksa schema database.
5. Periksa migration terakhir yang sudah diterapkan.
6. Periksa RLS policies.
7. Periksa authentication dan RBAC.
8. Periksa organization hierarchy.
9. Periksa UI components dan navigation.
10. Periksa cash management yang telah dibuat.
11. Periksa financial calculation engine jika sudah ada.
12. Periksa test suite.

Buat laporan kondisi proyek dan identifikasi bagian yang dapat digunakan kembali.

Jangan mengganti komponen yang sudah berfungsi hanya untuk membuat implementasi baru lebih mudah.

## 2.2 Aturan integritas

- Jangan menghapus migration sebelumnya.
- Jangan mengubah struktur tabel production secara langsung.
- Gunakan migration baru untuk perubahan schema.
- Jangan membuat tabel duplikat jika domain terkait sudah tersedia.
- Jangan membuat formula yang sama di beberapa tempat.
- Jangan menggunakan angka statis untuk menggantikan data database.
- Jangan menampilkan simulasi seolah-olah data aktual.
- Jangan mengabaikan RLS.
- Jangan mengekspos service role key.
- Jangan menyatakan implementasi selesai tanpa pengujian.

## 2.3 Aturan implementasi

Setiap modul harus memiliki:

1. Database migration.
2. Constraints dan indexes.
3. RLS policy.
4. RBAC permission.
5. Backend service.
6. API atau server action yang sesuai.
7. Validasi Zod.
8. UI yang benar-benar berfungsi.
9. Error handling.
10. Audit trail untuk operasi penting.
11. Unit test.
12. Integration test.
13. Dokumentasi.

Jika ada bagian yang tidak dapat diselesaikan karena dependensi atau keterbatasan lingkungan, tandai BLOCKED dan jelaskan.

---

# 3. TARGET HASIL TAHAP 2

Setelah Tahap 2 selesai, sistem harus mampu:

1. Mengelola treasury perusahaan.
2. Mengelola rekening bank dan saldo.
3. Mengelola pinjaman, deposito, dan investasi.
4. Mengelola piutang dan utang.
5. Mengelola persediaan dan working capital.
6. Mengelola budget dan forecast.
7. Menghasilkan cash flow forecast dengan metode direct dan indirect.
8. Mengelola multi-currency dan foreign exchange.
9. Menghitung financial ratios.
10. Mengelola asumsi finansial.
11. Membuat scenario dan sensitivity analysis.
12. Menyediakan template industri.
13. Menampilkan dashboard CFO, Treasury, Controller, dan Risk.
14. Membuat financial reports.
15. Menelusuri angka dashboard hingga transaksi pembentuknya.
16. Menyimpan histori dan versi forecast.
17. Menyediakan data terstruktur untuk integrasi Gemini pada Tahap 3.

---

# 4. DATABASE MIGRATIONS

Periksa schema Tahap 1 terlebih dahulu.

Buat migration baru dengan penomoran berurutan sesuai migration terakhir.

Jangan menggunakan nomor contoh secara membabi buta apabila nomor tersebut telah digunakan.

Kelompokkan migration berdasarkan domain.

## 4.1 Treasury

Tabel yang harus tersedia:

- bank_accounts
- bank_account_balances
- bank_transactions
- bank_reconciliations
- bank_reconciliation_items
- treasury_instruments
- deposits
- deposit_schedules
- loans
- loan_drawdowns
- loan_repayments
- loan_schedules
- credit_facilities
- interest_rate_histories
- cash_pooling_rules
- treasury_forecasts
- fx_exposures
- treasury_limits

## 4.2 Budgeting dan Financial Planning

- budgets
- budget_versions
- budget_lines
- budget_assumptions
- financial_assumptions
- assumption_versions
- forecast_models
- forecast_versions
- forecast_periods
- forecast_lines
- forecast_snapshots
- forecast_actual_comparisons
- capex_plans
- opex_plans
- revenue_plans
- expense_plans

## 4.3 Accounts Receivable

- customers
- customer_credit_profiles
- customer_invoices
- customer_invoice_lines
- customer_receipts
- customer_receipt_allocations
- customer_credit_notes
- collection_forecasts
- receivable_aging_snapshots
- collection_actions

## 4.4 Accounts Payable

- vendors
- vendor_credit_profiles
- vendor_invoices
- vendor_invoice_lines
- vendor_payments
- vendor_payment_allocations
- vendor_credit_notes
- payment_forecasts
- payable_aging_snapshots
- payment_plans

## 4.5 Inventory dan Working Capital

- inventory_items
- inventory_locations
- inventory_movements
- inventory_balances
- inventory_valuations
- inventory_forecasts
- working_capital_snapshots
- working_capital_assumptions

## 4.6 Currency

Gunakan tabel currency yang sudah dibuat pada Tahap 1 jika tersedia.

Pastikan tersedia:

- currencies
- exchange_rates
- exchange_rate_sources
- fx_conversion_records
- currency_revaluation_runs

Jangan membuat duplikasi currency master.

## 4.7 Industry Templates

- industries
- industry_templates
- industry_kpi_definitions
- industry_assumptions
- industry_thresholds
- company_industry_assignments
- industry_forecast_drivers

## 4.8 Scenario Engine

- scenarios
- scenario_versions
- scenario_assumptions
- scenario_variables
- scenario_calculation_runs
- scenario_results
- scenario_comparisons
- scenario_sensitivity_runs
- scenario_sensitivity_results

## 4.9 Financial Analytics

- financial_metrics
- financial_metric_definitions
- financial_calculation_runs
- financial_ratio_snapshots
- cash_flow_snapshots
- liquidity_snapshots
- financial_health_snapshots
- report_definitions
- report_runs

## 4.10 Data governance

Pastikan semua tabel relevan memiliki:

- id.
- tenant_id.
- company_id.
- branch_id jika relevan.
- created_at.
- updated_at.
- created_by.
- updated_by.
- status.
- source_reference jika diperlukan.

Tidak semua kolom harus dipaksakan ke setiap tabel. Tentukan berdasarkan domain dan integritas relasi.

Gunakan NUMERIC dengan presisi yang sesuai untuk uang, kurs, persentase, dan kuantitas.

Gunakan foreign key dan check constraints.

Buat indexes berdasarkan pola query aktual.

Buat unique constraints untuk mencegah data ganda.

Gunakan transaksi database untuk proses finansial yang memerlukan atomicity.

---

# 5. TREASURY MANAGEMENT MODULE

Implementasikan Treasury Management secara penuh.

## 5.1 Bank Account Management

Fitur:

- Tambah rekening bank.
- Edit rekening bank.
- Nonaktifkan rekening.
- Pilih perusahaan pemilik rekening.
- Pilih mata uang rekening.
- Tentukan jenis rekening.
- Input saldo awal.
- Input saldo tersedia.
- Input saldo diblokir.
- Input restricted balance.
- Input minimum operating balance.
- Riwayat perubahan saldo.
- Bank statement import.
- Bank transaction listing.
- Rekonsiliasi rekening.

Jenis rekening:

- Current Account.
- Savings Account.
- Time Deposit.
- Escrow Account.
- Restricted Account.
- Foreign Currency Account.
- Other.

Saldo rekening harus dapat dibedakan menjadi:

- Ledger Balance.
- Available Balance.
- Restricted Balance.
- Blocked Balance.
- Pending Transactions.

Jangan menyamakan ledger balance dengan available balance.

## 5.2 Bank Transaction

Sediakan:

- Transaction Date.
- Value Date.
- Description.
- Reference Number.
- Debit.
- Credit.
- Currency.
- Counterparty.
- Transaction Category.
- Reconciliation Status.
- Source.
- Attachment.

Import harus mendukung CSV terlebih dahulu.

Sediakan mapping kolom dan validasi sebelum menyimpan.

Deteksi transaksi duplikat menggunakan identitas transaksi dan fingerprint yang sesuai.

Jangan menghapus transaksi yang telah direkonsiliasi tanpa proses koreksi dan audit.

## 5.3 Bank Reconciliation

Bangun fitur rekonsiliasi bank.

Kemampuan:

- Upload statement.
- Preview data.
- Mapping kolom.
- Match transaksi otomatis.
- Match manual.
- Partial matching jika didukung aturan.
- Unmatched transaction.
- Duplicate detection.
- Reconciliation difference.
- Approval.
- Lock reconciliation period.

Simpan setiap hasil rekonsiliasi.

Buat reconciliation report.

Jangan menyatakan rekening sudah reconcile apabila masih terdapat selisih yang belum dijelaskan.

## 5.4 Deposits dan Investments

Kelola:

- Principal.
- Currency.
- Interest Rate.
- Start Date.
- Maturity Date.
- Day Count Convention.
- Interest Payment Frequency.
- Compounding Convention.
- Tax.
- Early Withdrawal Penalty.
- Bank.
- Investment Status.

Hitung bunga berdasarkan metode dan konvensi yang dipilih.

Sediakan maturity calendar.

Sediakan proyeksi penerimaan bunga.

## 5.5 Loans dan Credit Facilities

Kelola:

- Lender.
- Facility Type.
- Facility Limit.
- Drawdown.
- Outstanding Principal.
- Interest Rate.
- Fixed / Floating.
- Benchmark Rate.
- Spread.
- Repayment Frequency.
- Maturity.
- Grace Period.
- Fees.
- Covenants.
- Collateral Reference.

Buat loan amortization schedule.

Dukung metode:

- Equal Principal.
- Annuity.
- Bullet.
- Interest Only.
- Custom Repayment Schedule.

Tampilkan:

- Outstanding Debt.
- Upcoming Repayment.
- Interest Expense.
- Principal Repayment.
- Total Debt Service.
- Maturity Profile.
- Covenant Monitoring.

Jangan menyederhanakan semua pinjaman menjadi satu metode pembayaran.

## 5.6 Treasury Dashboard

KPI:

- Total Cash.
- Available Cash.
- Restricted Cash.
- Total Debt.
- Net Debt.
- Excess Cash.
- Deposits.
- Investment Portfolio.
- Upcoming Maturities.
- Interest Income.
- Interest Expense.
- FX Exposure.
- Liquidity Gap.

Semua KPI harus memiliki drill-down ke rekening, instrumen, atau transaksi pembentuknya.

---

# 6. ACCOUNTS RECEIVABLE

Implementasikan modul AR.

## 6.1 Customer Master

Field:

- Customer Code.
- Customer Name.
- Customer Type.
- Currency.
- Credit Limit.
- Payment Terms.
- Credit Risk Category.
- Status.
- Contact Information.

## 6.2 Invoice

Field:

- Invoice Number.
- Customer.
- Invoice Date.
- Due Date.
- Currency.
- Invoice Amount.
- Tax.
- Outstanding Amount.
- Status.
- Reference.
- Supporting Document.

Status:

- Draft.
- Submitted.
- Approved.
- Posted.
- Partially Paid.
- Paid.
- Overdue.
- Cancelled.

Sediakan mekanisme pembayaran sebagian dan alokasi penerimaan ke invoice.

Jangan menghitung penerimaan dua kali.

## 6.3 AR Aging

Kategori:

- Current.
- 1–30 Days.
- 31–60 Days.
- 61–90 Days.
- 91–120 Days.
- Over 120 Days.

Aging dihitung berdasarkan tanggal referensi yang dipilih pengguna.

Sediakan aging snapshot agar laporan historis tidak berubah hanya karena hari berjalan berganti.

## 6.4 Collection Forecast

Forecast penerimaan berdasarkan:

- Due Date.
- Customer Payment Behavior.
- Historical Collection.
- Payment Terms.
- Collection Probability.
- Manual Adjustment.

Rumus:

Expected Collection = Outstanding Amount × Collection Probability

Collection Probability harus memiliki sumber dan histori perubahan.

Sediakan skenario optimistik, base, dan konservatif.

Jangan menganggap seluruh invoice pasti tertagih pada tanggal jatuh tempo.

## 6.5 AR Dashboard

KPI:

- Total Receivables.
- Overdue Receivables.
- DSO.
- Collection Rate.
- Average Collection Delay.
- Bad Debt Exposure.
- Expected Collection.
- Top Overdue Customers.

---

# 7. ACCOUNTS PAYABLE

Implementasikan modul AP.

## 7.1 Vendor Master

Field:

- Vendor Code.
- Vendor Name.
- Vendor Category.
- Currency.
- Payment Terms.
- Bank Details.
- Tax Information.
- Risk Classification.
- Status.

Informasi bank vendor harus dilindungi sesuai RBAC dan kebijakan data sensitif.

## 7.2 Supplier Invoice

Kelola:

- Invoice Number.
- Vendor.
- Invoice Date.
- Due Date.
- Currency.
- Amount.
- Tax.
- Outstanding.
- Payment Status.
- Attachment.
- Approval Status.

Sediakan duplicate invoice detection.

Sediakan partial payment dan payment allocation.

## 7.3 AP Aging

Kategori aging sama dengan AR, dengan basis tanggal referensi yang dapat ditentukan.

## 7.4 Payment Planning

Fitur:

- Payment Calendar.
- Payment Priority.
- Payment Due Date.
- Early Payment Discount.
- Payment Terms.
- Cash Availability Check.
- Payment Proposal.
- Approval Workflow.
- Payment Forecast.

Buat simulasi perubahan tanggal pembayaran dan dampaknya terhadap cash position.

Tahap ini hanya membangun payment planning dan pencatatan status.

Jangan melakukan pembayaran bank secara otomatis.

## 7.5 AP Dashboard

KPI:

- Total Payables.
- Overdue Payables.
- Upcoming Payments.
- Average Payment Days.
- Early Payment Discount Opportunity.
- Payment Forecast.
- Cash Required for Payments.

---

# 8. INVENTORY DAN WORKING CAPITAL

Implementasikan working capital engine.

## 8.1 Inventory Management

Sediakan:

- Item Master.
- SKU.
- Category.
- Warehouse.
- Unit of Measure.
- Quantity.
- Unit Cost.
- Inventory Value.
- Movement History.
- Stock Aging.
- Inventory Valuation.

Gunakan metode valuasi yang dapat dikonfigurasi sesuai kebijakan akuntansi, misalnya FIFO atau weighted average.

Jangan mencampur metode valuasi dalam satu laporan tanpa penjelasan.

## 8.2 Working Capital Formula

DSO:

DSO = Average Trade Receivables / Credit Sales × Days in Period

DPO:

DPO = Average Trade Payables / Credit Purchases × Days in Period

DIO:

DIO = Average Inventory / Cost of Goods Sold × Days in Period

CCC:

CCC = DIO + DSO - DPO

Operating NWC:

Operating NWC = Trade Receivables + Inventory - Trade Payables

NWC Change:

Change in NWC = Current Period NWC - Previous Period NWC

Working Capital Requirement:

Working Capital Requirement harus dapat dihitung berdasarkan kebijakan bisnis yang terdefinisi, termasuk komponen operasi dan asumsi pertumbuhan.

## 8.3 Working Capital Dashboard

KPI:

- DSO.
- DPO.
- DIO.
- CCC.
- Net Working Capital.
- Working Capital Requirement.
- Inventory Turnover.
- AR Turnover.
- AP Turnover.

Tampilkan trend dan perbandingan per company, branch, industry, dan periode.

---

# 9. BUDGETING DAN FINANCIAL PLANNING

Bangun modul budget dan planning.

## 9.1 Budget Management

Sediakan:

- Annual Budget.
- Quarterly Budget.
- Monthly Budget.
- Department Budget.
- Cost Center Budget.
- CAPEX Budget.
- OPEX Budget.
- Revenue Budget.
- Cash Flow Budget.

Fitur:

- Create Budget.
- Copy Previous Budget.
- Budget Version.
- Submit.
- Review.
- Approve.
- Reject.
- Publish.
- Lock.
- Reopen sesuai kewenangan.

Setiap versi harus disimpan.

Budget yang telah disetujui tidak boleh ditimpa tanpa mekanisme revisi.

## 9.2 Financial Assumptions

Buat asumsi terstruktur:

### Revenue

- Revenue Growth.
- Sales Volume.
- Selling Price.
- Customer Mix.
- Product Mix.
- Seasonality.

### Cost

- COGS Ratio.
- Raw Material Cost.
- Labor Cost.
- Energy Cost.
- Logistics Cost.
- OPEX Growth.
- Payroll Growth.

### Working Capital

- DSO.
- DPO.
- DIO.
- Inventory Buffer.
- Collection Probability.

### Treasury

- Deposit Rate.
- Loan Rate.
- Minimum Cash.
- Required Liquidity.
- Debt Repayment.
- FX Assumptions.

### Macro

- Inflation.
- Interest Rate.
- Exchange Rate.
- Commodity Price.
- Economic Growth.

### Capital Expenditure

- CAPEX Plan.
- Investment Timing.
- Payment Schedule.
- Useful Life jika dibutuhkan.

Setiap asumsi wajib menyimpan:

- Value.
- Unit.
- Source.
- Effective Period.
- Owner.
- Confidence.
- Approval Status.
- Version.
- Scenario.

## 9.3 Budget vs Actual

Variance:

Variance = Actual - Budget

Variance Percentage:

Variance % = (Actual - Budget) / ABS(Budget) × 100%

Jika Budget = 0, jangan menghasilkan pembagian tidak valid.

Tampilkan not applicable atau indikator baru sesuai aturan laporan.

Favorable / Unfavorable harus ditentukan berdasarkan sifat akun dan perspektif manajemen.

## 9.4 Budget Dashboard

KPI:

- Total Budget.
- Actual Spending.
- Budget Remaining.
- Budget Utilization.
- Revenue Variance.
- OPEX Variance.
- CAPEX Variance.
- Cash Flow Variance.

---

# 10. HYBRID CASH FLOW ENGINE

Ini merupakan salah satu komponen terpenting Tahap 2.

Buat satu cash flow engine yang mendukung Direct dan Indirect Method.

## 10.1 Direct Method

Forecast cash flow berdasarkan transaksi dan proyeksi kas.

Cash Inflow:

- Customer Collections.
- Other Operating Receipts.
- Interest Received.
- Asset Sales.
- Loan Drawdown.
- Capital Injection.

Cash Outflow:

- Supplier Payments.
- Payroll.
- Tax Payments.
- Operating Expenses.
- CAPEX.
- Debt Principal.
- Interest Payments.
- Dividend Payments.

Rumus:

Net Cash Flow = Total Cash Inflow - Total Cash Outflow

Ending Cash = Beginning Cash + Net Cash Flow

Beginning Cash(t+1) = Ending Cash(t)

## 10.2 Indirect Method

Mulai dari Net Income.

Tambahkan atau kurangkan:

- Depreciation.
- Amortization.
- Non-cash Expenses.
- Non-cash Gains.
- Change in Receivables.
- Change in Inventory.
- Change in Payables.
- Tax Paid.
- Interest Paid sesuai kebijakan klasifikasi.
- Other Operating Adjustments.

Lanjutkan dengan:

- Investing Cash Flow.
- Financing Cash Flow.

Pisahkan komponen berdasarkan kebijakan klasifikasi arus kas yang dikonfigurasi.

## 10.3 Reconciliation

Sediakan reconciliation antara direct dan indirect.

Tampilkan:

- Direct Operating Cash Flow.
- Indirect Operating Cash Flow.
- Variance.
- Missing Data.
- Mapping Issues.
- Unclassified Transactions.
- Reconciliation Status.

Status:

- Reconciled.
- Variance Detected.
- Insufficient Data.
- Mapping Required.

Jangan memaksakan kedua metode sama jika sumber data tidak lengkap.

## 10.4 Forecast Period

Dukung:

- Daily.
- Weekly.
- Monthly.
- Quarterly.
- Annual.

Sediakan forecast 13 minggu sebagai salah satu pilihan utama untuk treasury.

Forecast harus menyimpan snapshot dan versi.

---

# 11. MULTI-CURRENCY ENGINE

Bangun multi-currency yang konsisten di seluruh modul.

## 11.1 Currency Master

Sediakan:

- ISO Currency Code.
- Currency Name.
- Decimal Precision.
- Active Status.

## 11.2 Exchange Rate

Jenis kurs:

- Spot.
- Closing.
- Average.
- Historical.
- Budget.
- Forecast.
- Manual Override.

Setiap kurs menyimpan:

- Base Currency.
- Quote Currency.
- Rate.
- Effective Date.
- Source.
- Retrieval Date.
- Approval Status.

## 11.3 Conversion

Gunakan satu definisi konversi yang konsisten.

Jika rate menyatakan unit quote currency per satu unit base currency:

Converted Amount = Source Amount × Rate

Pastikan arah kurs tidak terbalik.

## 11.4 Multi-currency Reporting

Sediakan:

- Transaction Currency.
- Functional Currency.
- Group Reporting Currency.

Tampilkan nilai asli dan nilai konversi secara berdampingan jika relevan.

Simpan rate yang digunakan untuk setiap hasil perhitungan atau snapshot laporan.

Jangan menghitung ulang histori dengan kurs hari ini.

## 11.5 FX Exposure

FX Exposure = Foreign Currency Assets - Foreign Currency Liabilities

FX Impact = Foreign Currency Exposure × Exchange Rate Change

Dukung analisis:

- Currency Exposure.
- Net Exposure.
- Sensitivity.
- FX Gain/Loss Estimate.
- Currency Concentration.

---

# 12. INDUSTRY TEMPLATES ENGINE

Buat engine industri yang dapat dikonfigurasi.

Template bukan sekadar daftar KPI.

Setiap template harus mempunyai:

- Industry Metadata.
- KPI Definitions.
- Driver Definitions.
- Default Assumptions.
- Forecast Logic.
- Risk Thresholds.
- Scenario Variables.
- Formula Configuration.
- Dashboard Configuration.

## 12.1 Manufacturing

Drivers:

- Production Volume.
- Capacity Utilization.
- Selling Price.
- Raw Material Cost.
- Energy Cost.
- Labor Cost.
- Inventory Days.
- Scrap Rate.
- Production Lead Time.

KPI:

- Gross Margin.
- Contribution Margin.
- Capacity Utilization.
- Inventory Turnover.
- Production Cash Conversion.
- Manufacturing Cost per Unit.

Simulasi:

- Raw material price increase.
- Production volume decrease.
- Energy price shock.
- Inventory accumulation.
- Delayed customer collection.

## 12.2 Food & Beverage

Drivers:

- Outlet Sales.
- Average Ticket.
- Customer Count.
- Food Cost.
- Labor Cost.
- Rent.
- Waste.
- Inventory Days.

KPI:

- Food Cost Percentage.
- Sales per Outlet.
- Gross Margin.
- Waste Percentage.
- Inventory Turnover.
- Outlet Cash Flow.

## 12.3 Retail & Distribution

Drivers:

- Sales Volume.
- Selling Price.
- Discount.
- Inventory.
- Supplier Terms.
- Store Expansion.

KPI:

- Same Store Sales.
- Inventory Turnover.
- Gross Margin.
- Cash Conversion.
- Sales per Store.

## 12.4 Construction & EPC

Drivers:

- Contract Value.
- Project Progress.
- Billing Milestone.
- Retention.
- Down Payment.
- Project Cost.
- Subcontractor Payments.

KPI:

- Project Cash Flow.
- Contract Asset.
- Retention Receivable.
- Project Margin.
- Cost to Complete.
- Project Cash Gap.

## 12.5 Logistics

Drivers:

- Shipment Volume.
- Freight Rate.
- Fuel Price.
- Fleet Utilization.
- Maintenance Cost.
- Customer Collection Days.

KPI:

- Revenue per Shipment.
- Cost per Shipment.
- Fleet Utilization.
- Fuel Cost Ratio.
- Logistics Cash Conversion.

## 12.6 Mining

Drivers:

- Production Volume.
- Commodity Price.
- Stripping Ratio.
- Fuel Cost.
- Royalty.
- Hauling Cost.
- CAPEX.

KPI:

- Cash Cost per Unit.
- EBITDA per Unit.
- Commodity Exposure.
- Sustaining CAPEX.
- Mine Cash Flow.

## 12.7 Agriculture & Plantation

Drivers:

- Harvest Volume.
- Yield.
- Commodity Price.
- Fertilizer Cost.
- Labor.
- Weather.
- Harvest Seasonality.

KPI:

- Yield per Hectare.
- Cost per Ton.
- Harvest Cash Flow.
- Seasonal Liquidity Requirement.

## 12.8 Hospitality

Drivers:

- Occupancy.
- Average Daily Rate.
- Revenue per Available Room.
- Seasonality.
- Payroll.
- Maintenance.

KPI:

- Occupancy Rate.
- ADR.
- RevPAR.
- Operating Cash Flow.

## 12.9 Healthcare

Drivers:

- Patient Volume.
- Payer Mix.
- Average Revenue per Patient.
- Claim Collection.
- Medical Supplies.
- Payroll.

KPI:

- Days Sales Outstanding.
- Claim Collection Days.
- Revenue per Patient.
- Operating Cash Flow.

## 12.10 SaaS & Technology

Drivers:

- MRR.
- ARR.
- New Customers.
- Churn.
- Expansion Revenue.
- CAC.
- Payroll.
- Infrastructure Cost.

KPI:

- MRR Growth.
- ARR.
- Churn.
- Gross Margin.
- Burn Rate.
- Cash Runway.
- CAC Payback.

## 12.11 Energy & Utilities

Drivers:

- Production.
- Commodity Price.
- Fuel Cost.
- Energy Purchase Cost.
- Tariff.
- CAPEX.

KPI:

- Cost per Unit.
- Operating Margin.
- Fuel Exposure.
- Capital Intensity.

## 12.12 Property

Drivers:

- Units Sold.
- Sales Collection.
- Construction Progress.
- Land Cost.
- Construction Cost.
- Customer Down Payment.

KPI:

- Presales.
- Collection Rate.
- Project Cash Flow.
- Inventory of Units.
- Cash Conversion.

## 12.13 Automotive

Drivers:

- Vehicle Sales.
- Production.
- Dealer Inventory.
- Parts Cost.
- Warranty Cost.
- Supplier Terms.

KPI:

- Units Sold.
- Inventory Days.
- Gross Margin.
- Supplier Exposure.

## 12.14 Education

Drivers:

- Student Enrollment.
- Tuition Fee.
- Collection Rate.
- Scholarship.
- Payroll.
- Campus CAPEX.

KPI:

- Revenue per Student.
- Collection Rate.
- Student Retention.
- Operating Cash Flow.

## 12.15 Telecommunications

Drivers:

- Subscribers.
- ARPU.
- Churn.
- Network CAPEX.
- Bandwidth Cost.
- Interconnection Cost.

KPI:

- ARPU.
- Churn.
- Revenue per Subscriber.
- Network CAPEX Ratio.
- Operating Cash Flow.

Template industri harus dapat dikembangkan melalui konfigurasi tanpa mengubah core financial engine.

---

# 13. SCENARIO ENGINE DAN SIMULATION

Bangun scenario engine yang menghitung ulang proyeksi keuangan.

## 13.1 Scenario Types

Sediakan:

- Base Case.
- Optimistic.
- Pessimistic.
- Stress Case.
- Custom Scenario.

## 13.2 Input Variables

Variabel umum:

- Revenue Growth.
- Sales Volume.
- Selling Price.
- COGS.
- OPEX.
- Payroll.
- DSO.
- DPO.
- DIO.
- Interest Rate.
- Exchange Rate.
- Inflation.
- Commodity Price.
- CAPEX.
- Debt Repayment.
- Tax.

Variabel industri khusus harus dapat ditambahkan melalui industry template.

## 13.3 Scenario Versioning

Setiap scenario mempunyai:

- Scenario ID.
- Scenario Name.
- Scenario Type.
- Version.
- Owner.
- Company.
- Period.
- Assumptions.
- Created At.
- Approval Status.
- Calculation Status.

Scenario yang telah disimpan tidak boleh berubah diam-diam.

Setiap perubahan asumsi membuat versi baru atau revision yang dapat ditelusuri.

## 13.4 Simulation Engine

Ketika pengguna mengubah asumsi:

1. Validasi input.
2. Simpan revision.
3. Jalankan calculation engine.
4. Hitung ulang forecast.
5. Hitung cash position.
6. Hitung liquidity gap.
7. Hitung working capital.
8. Hitung financial ratios.
9. Simpan hasil.
10. Bandingkan dengan scenario pembanding.

Jangan melakukan perhitungan utama hanya di browser.

## 13.5 Scenario Outputs

Tampilkan:

- Revenue.
- EBITDA.
- Net Income.
- Operating Cash Flow.
- Free Cash Flow.
- Beginning Cash.
- Ending Cash.
- Minimum Cash.
- Liquidity Gap.
- Debt Outstanding.
- Debt Service.
- Working Capital.
- DSO.
- DPO.
- DIO.
- CCC.
- Cash Runway.

## 13.6 Sensitivity Analysis

Buat analisis sensitivitas:

- One-variable sensitivity.
- Two-variable sensitivity.
- Percentage shock.
- Range-based sensitivity.
- Threshold analysis.

Contoh:

- Revenue turun 5%, 10%, 15%, 20%.
- COGS naik 3%, 5%, 10%.
- DSO bertambah 10, 20, 30 hari.
- Interest rate naik 1%, 2%, 3%.
- Kurs berubah 2%, 5%, 10%.
- Commodity price berubah 5%, 10%, 20%.

Hasil harus menunjukkan dampak pada:

- Ending Cash.
- Minimum Cash.
- Liquidity Gap.
- EBITDA.
- Net Income.
- Debt Service.
- Working Capital.

Gunakan kombinasi parameter yang tervalidasi.

Batasi jumlah kombinasi untuk mencegah proses komputasi tidak terkendali.

## 13.7 Liquidity Stress Testing

Buat stress test berdasarkan:

- Revenue decline.
- Collection delay.
- Supplier payment acceleration.
- Inventory increase.
- FX shock.
- Interest rate shock.
- Debt maturity concentration.
- CAPEX overrun.

Tampilkan:

- Minimum Liquidity.
- Shortfall Period.
- Required Funding.
- Cash Runway.
- Recovery Period.

Berikan penjelasan sumber risiko dan asumsi yang digunakan.

---

# 14. FINANCIAL CALCULATION ENGINE

Buat central financial calculation engine.

Seluruh formula harus mempunyai definisi dan unit test.

Jangan membuat perhitungan keuangan tersebar di UI.

## 14.1 Cash Position

Total Cash:

Total Cash = Cash on Hand + Bank Balance

Available Cash:

Available Cash = Total Cash - Restricted Cash - Blocked Cash

Excess Cash:

Excess Cash = Available Cash - Minimum Operating Cash

Liquidity Gap:

Liquidity Gap = Required Liquidity - Available Cash

## 14.2 Cash Flow

Net Cash Flow:

Net Cash Flow = Total Cash Inflow - Total Cash Outflow

Ending Cash:

Ending Cash = Beginning Cash + Net Cash Flow

Operating Cash Flow Direct:

OCF Direct = Operating Cash Receipts - Operating Cash Payments

Operating Cash Flow Indirect:

OCF Indirect = Net Income + Non-cash Expenses - Non-cash Gains - Change in Operating NWC

Free Cash Flow:

FCF = Operating Cash Flow - CAPEX

## 14.3 Profitability

Gross Profit:

Gross Profit = Revenue - COGS

Gross Margin:

Gross Margin = Gross Profit / Revenue × 100%

EBITDA:

EBITDA = EBIT + Depreciation + Amortization

EBITDA Margin:

EBITDA Margin = EBITDA / Revenue × 100%

Net Profit Margin:

Net Profit Margin = Net Income / Revenue × 100%

ROIC:

ROIC = NOPAT / Average Invested Capital

NOPAT:

NOPAT = EBIT × (1 - Effective Tax Rate)

Jangan menggunakan tarif pajak default sebagai fakta apabila tarif yang berlaku belum dikonfirmasi.

## 14.4 Liquidity Ratios

Current Ratio:

Current Ratio = Current Assets / Current Liabilities

Quick Ratio:

Quick Ratio = (Current Assets - Inventory - Prepaid Expenses) / Current Liabilities

Cash Ratio:

Cash Ratio = Cash and Cash Equivalents / Current Liabilities

Cash Runway:

Cash Runway = Available Cash / Average Monthly Net Cash Burn

Jika burn rate nol atau negatif, tampilkan kondisi cash generating atau not applicable sesuai konteks.

## 14.5 Working Capital

DSO:

DSO = Average AR / Credit Sales × Days in Period

DPO:

DPO = Average AP / Credit Purchases × Days in Period

DIO:

DIO = Average Inventory / COGS × Days in Period

CCC:

CCC = DIO + DSO - DPO

Operating NWC:

Operating NWC = AR + Inventory - AP

## 14.6 Debt dan Treasury

Interest:

Interest = Principal × Annual Interest Rate × Days / Day Count Basis

Closing Debt:

Closing Debt = Opening Debt + Drawdown - Principal Repayment

Net Debt:

Net Debt = Interest-bearing Debt - Eligible Cash

Debt to Equity:

Debt to Equity = Total Debt / Total Equity

Debt to EBITDA:

Debt to EBITDA = Net Debt / EBITDA

Interest Coverage:

Interest Coverage = EBIT / Interest Expense

DSCR:

DSCR = Cash Available for Debt Service / Total Debt Service

## 14.7 Budget Variance

Variance:

Variance = Actual - Budget

Variance Percentage:

Variance % = (Actual - Budget) / ABS(Budget) × 100%

Favorable dan unfavorable harus mengikuti klasifikasi akun.

## 14.8 Foreign Exchange

FX Exposure:

FX Exposure = Foreign Currency Assets - Foreign Currency Liabilities

FX Impact:

FX Impact = FX Exposure × Exchange Rate Change

Gunakan kurs dan arah kuotasi yang konsisten.

## 14.9 Inventory

Inventory Turnover:

Inventory Turnover = COGS / Average Inventory

Inventory Days:

Inventory Days = Average Inventory / COGS × Days in Period

## 14.10 Break-even

Break-even Quantity:

BE Quantity = Fixed Cost / (Selling Price per Unit - Variable Cost per Unit)

Contribution Margin Ratio:

CM Ratio = (Revenue - Variable Cost) / Revenue

Break-even Revenue:

BE Revenue = Fixed Cost / CM Ratio

Validasi denominator dan tampilkan hasil tidak terdefinisi apabila tidak memenuhi syarat.

## 14.11 Financial Health

Buat configurable scoring berdasarkan:

- Liquidity.
- Profitability.
- Leverage.
- Working Capital.
- Cash Flow.
- Debt Service.

Setiap score harus menyimpan:

- Metric.
- Weight.
- Threshold.
- Normalization Method.
- Formula Version.
- Calculation Date.

Jangan membuat skor kesehatan keuangan yang tidak dapat dijelaskan.

---

# 15. DASHBOARD DAN UI/UX

Implementasikan dashboard dengan data nyata.

## 15.1 Executive Dashboard

KPI:

- Consolidated Cash.
- Available Cash.
- Net Debt.
- Revenue.
- EBITDA.
- Operating Cash Flow.
- Free Cash Flow.
- Liquidity Gap.
- Forecast Accuracy.

## 15.2 CFO Dashboard

- Cash Flow Trend.
- Forecast vs Actual.
- Budget vs Actual.
- Working Capital.
- Debt Profile.
- Financial Ratios.
- Scenario Comparison.
- Liquidity Risk.

## 15.3 Treasury Dashboard

- Bank Balances.
- Cash by Currency.
- Cash by Company.
- Deposits.
- Loan Maturities.
- FX Exposure.
- Interest Income.
- Interest Expense.
- Daily Cash Forecast.

## 15.4 Controller Dashboard

- Budget Utilization.
- OPEX Variance.
- CAPEX Variance.
- Revenue Variance.
- Unreconciled Items.
- Pending Approvals.
- Period Status.

## 15.5 Risk Dashboard

- Minimum Cash.
- Liquidity Gap.
- DSO Risk.
- DPO Risk.
- Debt Maturity.
- FX Exposure.
- Interest Rate Exposure.
- Scenario Stress Results.

## 15.6 Scenario Dashboard

- Base vs Optimistic.
- Base vs Pessimistic.
- Base vs Stress.
- Sensitivity Heatmap.
- Cash Flow Waterfall.
- Liquidity Shortfall.
- Recovery Timeline.

## 15.7 UI Standards

Gunakan design system Tahap 1.

Setiap halaman harus memiliki:

- Page Title.
- Description.
- Breadcrumb.
- Context Selector.
- Filter.
- Action Buttons.
- Data Table.
- Pagination.
- Loading State.
- Empty State.
- Error State.
- Confirmation Dialog.

Sediakan drill-down.

Klik KPI harus membuka detail pembentuk angka.

Klik grafik harus dapat memfilter atau membuka data terkait jika relevan.

Semua tombol harus memiliki aksi nyata.

Semua tabel harus mengambil data sesuai hak akses.

Sediakan format angka dan tanggal lokal Indonesia, dengan dukungan currency lain.

Jangan mengorbankan keterbacaan angka finansial.

---

# 16. FINANCIAL REPORTING

Buat laporan berikut:

1. Daily Cash Position.
2. Weekly Cash Forecast.
3. 13-Week Cash Flow Forecast.
4. Monthly Cash Flow.
5. Treasury Position.
6. Bank Balance Report.
7. Loan Schedule.
8. Deposit Maturity Report.
9. AR Aging.
10. AP Aging.
11. Working Capital Report.
12. Budget vs Actual.
13. Forecast vs Actual.
14. Financial Ratios.
15. Scenario Comparison.
16. FX Exposure.
17. Liquidity Stress Report.
18. Industry KPI Report.

Setiap laporan memiliki:

- Reporting Period.
- Tenant.
- Company.
- Currency.
- Generated At.
- Data As Of.
- Filter Criteria.
- Source Data Reference.

Sediakan export CSV dan XLSX terlebih dahulu.

PDF dapat dibuat jika infrastruktur dan library tersedia.

Pastikan export menerapkan authorization yang sama dengan data di aplikasi.

---

# 17. BACKEND SERVICE DAN API

Buat service modular.

Contoh:

- treasuryService
- bankAccountService
- bankTransactionService
- reconciliationService
- depositService
- loanService
- receivableService
- payableService
- inventoryService
- workingCapitalService
- budgetService
- assumptionService
- forecastService
- currencyService
- industryTemplateService
- scenarioService
- sensitivityService
- financialCalculationService
- reportingService

Pisahkan repository, business logic, validation, authorization, dan API handler.

Semua endpoint harus:

- Memvalidasi session.
- Memvalidasi tenant context.
- Memvalidasi company access.
- Memeriksa permission.
- Memvalidasi input.
- Menangani error.
- Mencatat audit untuk operasi penting.
- Mengembalikan response konsisten.

Jangan memberikan akses database tanpa batas melalui frontend.

---

# 18. ROLE DAN PERMISSION

Periksa RBAC Tahap 1.

Tambahkan permission untuk modul baru tanpa membuat sistem RBAC kedua.

Permission minimum:

Treasury:
- treasury.view
- treasury.create
- treasury.update
- treasury.approve
- treasury.reconcile
- treasury.export

AR:
- ar.view
- ar.create
- ar.update
- ar.submit
- ar.approve
- ar.export

AP:
- ap.view
- ap.create
- ap.update
- ap.submit
- ap.approve
- ap.export

Budget:
- budget.view
- budget.create
- budget.update
- budget.submit
- budget.approve
- budget.publish
- budget.lock

Forecast:
- forecast.view
- forecast.create
- forecast.update
- forecast.submit
- forecast.approve
- forecast.publish

Scenario:
- scenario.view
- scenario.create
- scenario.update
- scenario.run
- scenario.approve
- scenario.export

Reporting:
- reporting.view
- reporting.export

Gunakan maker-checker untuk proses yang membutuhkan persetujuan.

Pembuat transaksi tidak boleh menyetujui transaksi yang sama jika kebijakan maker-checker melarangnya.

Pastikan seluruh permission juga ditegakkan di backend dan RLS sesuai kebutuhan.

---

# 19. PERFORMANCE DAN DATA INTEGRITY

Implementasikan:

- Pagination.
- Server-side filtering.
- Server-side sorting.
- Database indexing.
- Query optimization.
- Avoid N+1 queries.
- Calculation batching.
- Calculation run status.
- Background processing untuk simulasi berat bila tersedia.
- Idempotency untuk proses berulang.
- Transactional writes.
- Optimistic locking atau concurrency control untuk data yang dapat diedit bersamaan.

Untuk proses simulasi yang berat:

- Jangan menjalankan komputasi tidak terbatas dalam request HTTP.
- Buat calculation job dengan status.
- Simpan input snapshot.
- Simpan output.
- Simpan error.
- Sediakan mekanisme retry yang aman.

Jangan mengubah hasil forecast yang telah dipublikasikan ketika pengguna menjalankan scenario baru.

---

# 20. TESTING WAJIB

Gunakan test framework yang telah ada. Jika belum tersedia, tambahkan framework yang sesuai.

## 20.1 Unit Tests

Uji:

- Cash position.
- Direct cash flow.
- Indirect cash flow.
- Reconciliation.
- DSO.
- DPO.
- DIO.
- CCC.
- Working capital.
- Current ratio.
- Quick ratio.
- Cash ratio.
- Gross margin.
- EBITDA.
- FCF.
- ROIC.
- Interest calculation.
- Loan amortization.
- Deposit maturity.
- FX conversion.
- FX exposure.
- Budget variance.
- Forecast.
- Scenario calculation.
- Sensitivity analysis.
- Industry KPIs.

Test wajib meliputi:

- Normal case.
- Zero value.
- Negative value yang sah.
- Missing data.
- Division by zero.
- Rounding.
- Currency mismatch.
- Invalid period.
- Boundary conditions.

## 20.2 Integration Tests

Uji:

- Create bank account.
- Add bank transaction.
- Import statement.
- Reconciliation.
- Create deposit.
- Create loan.
- Record repayment.
- Create customer.
- Create invoice.
- Record receipt.
- Create vendor.
- Create supplier invoice.
- Record payment.
- Create budget.
- Approve budget.
- Create forecast.
- Save forecast snapshot.
- Create scenario.
- Run simulation.
- Generate report.

## 20.3 Security Tests

Uji:

- User tidak memiliki akses ke company lain.
- User tidak dapat mengubah tenant context secara ilegal.
- User tidak dapat menyetujui transaksi tanpa permission.
- User tidak dapat membaca bank detail tanpa izin.
- User tidak dapat membaca forecast perusahaan lain.
- User tidak dapat mengakses scenario yang tidak diizinkan.
- Export tidak dapat melewati RLS.
- RLS tetap aktif untuk seluruh tabel sensitif.

## 20.4 Financial Reconciliation Tests

Pastikan:

Beginning Cash + Net Cash Flow = Ending Cash

Opening Debt + Drawdown - Principal Repayment = Closing Debt

AR Opening + Invoice - Collection - Credit Note - Write-off = AR Closing, dengan penyesuaian dan definisi yang tepat.

AP Opening + Supplier Invoice - Payment - Credit Note = AP Closing, dengan penyesuaian yang tepat.

Inventory Opening + Inflow - Outflow = Inventory Closing, sesuai basis kuantitas atau valuasi.

Currency conversion harus konsisten dengan rate dan arah kuotasi yang tersimpan.

---

# 21. END-TO-END TESTING

Buat skenario pengujian bisnis lengkap.

## Test Scenario A — Treasury

1. Login sebagai Treasury Manager.
2. Pilih perusahaan.
3. Buat rekening bank.
4. Masukkan saldo.
5. Import bank statement.
6. Lakukan reconciliation.
7. Buat deposito.
8. Buat pinjaman.
9. Lihat treasury dashboard.
10. Export treasury report.

## Test Scenario B — AR/AP

1. Buat customer.
2. Buat invoice.
3. Input receipt.
4. Alokasikan pembayaran.
5. Lihat AR aging.
6. Buat vendor.
7. Buat supplier invoice.
8. Buat payment plan.
9. Lihat AP aging.
10. Lihat dampak terhadap forecast.

## Test Scenario C — Budget dan Forecast

1. Buat budget.
2. Input revenue.
3. Input OPEX.
4. Input CAPEX.
5. Submit.
6. Approve.
7. Publish.
8. Buat forecast.
9. Hitung cash flow.
10. Bandingkan dengan actual.

## Test Scenario D — Multi-currency

1. Buat transaksi IDR.
2. Buat transaksi USD.
3. Simpan exchange rate.
4. Hitung konversi.
5. Buat laporan mata uang dasar.
6. Periksa translasi.
7. Periksa histori kurs.

## Test Scenario E — Scenario Simulation

1. Buat base scenario.
2. Duplikasi scenario.
3. Ubah revenue growth.
4. Ubah DSO.
5. Ubah interest rate.
6. Jalankan simulasi.
7. Bandingkan hasil.
8. Lihat liquidity gap.
9. Export hasil.

## Test Scenario F — Industry Template

1. Pilih industri manufacturing.
2. Atur production volume.
3. Atur raw material price.
4. Atur capacity utilization.
5. Jalankan forecast.
6. Jalankan stress scenario.
7. Lihat industry dashboard.
8. Ganti industri ke F&B pada entitas uji yang berbeda.
9. Pastikan konfigurasi tidak merusak hasil entitas pertama.

---

# 22. DOCUMENTATION

Buat dokumentasi aktual:

docs/phase-2/
  phase-2-architecture.md
  database-schema.md
  treasury-module.md
  ar-ap-module.md
  working-capital.md
  budgeting.md
  forecast-engine.md
  multi-currency.md
  industry-templates.md
  scenario-engine.md
  formula-registry.md
  api-contracts.md
  rls-and-permissions.md
  testing-report.md
  deployment-notes.md

Dokumentasikan:

- Struktur database.
- Relasi antar tabel.
- Business rules.
- Formula.
- Sumber data.
- Currency convention.
- Forecast logic.
- Scenario logic.
- Industry drivers.
- API.
- Permission.
- Test results.

Jangan membuat dokumentasi yang tidak sesuai implementasi aktual.

---

# 23. ACCEPTANCE CRITERIA TAHAP 2

Tahap 2 hanya dapat dinyatakan lulus jika kriteria berikut telah diverifikasi.

## A. Treasury

- [ ] Bank account dapat dibuat, diedit, dan dinonaktifkan.
- [ ] Saldo dapat dicatat.
- [ ] Bank statement dapat diimpor.
- [ ] Duplicate transaction dapat dideteksi.
- [ ] Rekonsiliasi berfungsi.
- [ ] Deposito dapat dikelola.
- [ ] Pinjaman dapat dikelola.
- [ ] Loan schedule dihitung dengan benar.
- [ ] Treasury dashboard mengambil data nyata.

## B. AR/AP

- [ ] Customer dan vendor master berfungsi.
- [ ] Invoice dapat dibuat dan disimpan.
- [ ] Receipt dan payment dapat dialokasikan.
- [ ] Partial payment berfungsi.
- [ ] Aging dihitung berdasarkan tanggal referensi.
- [ ] Collection forecast berfungsi.
- [ ] Payment forecast berfungsi.
- [ ] AR/AP dashboard berfungsi.

## C. Working Capital

- [ ] Inventory dapat dicatat.
- [ ] Inventory movement berfungsi.
- [ ] Inventory valuation sesuai metode yang dipilih.
- [ ] DSO dihitung.
- [ ] DPO dihitung.
- [ ] DIO dihitung.
- [ ] CCC dihitung.
- [ ] Working capital report berfungsi.

## D. Budget dan Forecast

- [ ] Budget dapat dibuat.
- [ ] Budget versioning berfungsi.
- [ ] Maker-checker berfungsi.
- [ ] Budget approval berfungsi.
- [ ] Actual vs budget berfungsi.
- [ ] Assumption management berfungsi.
- [ ] Forecast dapat dibuat.
- [ ] Forecast snapshot tersimpan.
- [ ] Forecast versioning berfungsi.

## E. Hybrid Cash Flow

- [ ] Direct cash flow berfungsi.
- [ ] Indirect cash flow berfungsi.
- [ ] Reconciliation tersedia.
- [ ] Perbedaan dapat dijelaskan.
- [ ] 13-week cash forecast tersedia.
- [ ] Ending cash roll-forward konsisten.

## F. Multi-currency

- [ ] Currency master tersedia.
- [ ] Exchange rate tersimpan.
- [ ] Konversi akurat.
- [ ] Arah kurs tervalidasi.
- [ ] Nilai transaksi asli dipertahankan.
- [ ] Laporan multi-currency berfungsi.
- [ ] Histori kurs dapat ditelusuri.

## G. Industry Templates

- [ ] Seluruh industri minimum tersedia.
- [ ] Industry KPI dapat dikonfigurasi.
- [ ] Industry assumptions dapat diedit.
- [ ] Industry forecast driver berfungsi.
- [ ] Template tidak merusak core financial engine.
- [ ] Setiap industri memiliki test yang relevan.

## H. Scenario Engine

- [ ] Base scenario tersedia.
- [ ] Optimistic scenario tersedia.
- [ ] Pessimistic scenario tersedia.
- [ ] Stress scenario tersedia.
- [ ] Custom scenario tersedia.
- [ ] Assumption versioning berfungsi.
- [ ] Recalculation berfungsi.
- [ ] Sensitivity analysis berfungsi.
- [ ] Liquidity stress testing berfungsi.
- [ ] Scenario comparison berfungsi.

## I. Dashboard dan Reporting

- [ ] Executive dashboard berfungsi.
- [ ] CFO dashboard berfungsi.
- [ ] Treasury dashboard berfungsi.
- [ ] Controller dashboard berfungsi.
- [ ] Risk dashboard berfungsi.
- [ ] Scenario dashboard berfungsi.
- [ ] Drill-down berfungsi.
- [ ] CSV export berfungsi.
- [ ] XLSX export berfungsi.
- [ ] Authorization pada export berfungsi.

## J. Security dan Testing

- [ ] RBAC untuk modul baru aktif.
- [ ] RLS untuk tabel baru aktif.
- [ ] Cross-tenant isolation lulus.
- [ ] Cross-company isolation lulus.
- [ ] Financial unit test lulus.
- [ ] Integration test lulus.
- [ ] E2E test utama lulus.
- [ ] TypeScript check lulus.
- [ ] Lint lulus.
- [ ] Production build lulus.

---

# 24. FORMAT LAPORAN PENYELESAIAN

Setelah implementasi, berikan laporan dengan struktur:

## 1. Implementation Summary

Jelaskan pekerjaan yang benar-benar selesai.

## 2. Files Created

Daftar file baru.

## 3. Files Modified

Daftar file yang diubah.

## 4. Database Migrations

Daftar migration baru beserta ringkasan tabel, constraints, indexes, dan RLS.

## 5. Implemented Modules

Daftar modul yang sudah berfungsi.

## 6. Formula Registry

Daftar formula yang telah diimplementasikan dan diuji.

## 7. UI Pages

Daftar halaman yang tersedia.

## 8. Test Results

Tampilkan hasil aktual:

- Unit Tests.
- Integration Tests.
- Security Tests.
- E2E Tests.
- TypeScript.
- Lint.
- Build.

Jangan mengarang hasil test.

## 9. Acceptance Criteria

Gunakan status:

- PASS.
- FAIL.
- BLOCKED.
- NOT IMPLEMENTED.

Berikan bukti untuk setiap status.

## 10. Outstanding Issues

Daftar masalah yang belum diselesaikan.

## 11. Handover to Phase 3

Berikan informasi:

- Migration terakhir.
- Modul selesai.
- Modul belum selesai.
- Formula tersedia.
- API yang tersedia.
- Database schema untuk AI.
- Dashboard yang tersedia.
- Test yang sudah dijalankan.
- Known issues.
- Instruksi melanjutkan Tahap 3.

---

# 25. INSTRUKSI EKSEKUSI

Mulai dengan INSPECT repository dan hasil Tahap 1.

Jangan langsung menghasilkan seluruh kode tanpa memeriksa project.

Setelah inspeksi:

1. Buat Phase 2 Implementation Plan.
2. Identifikasi dependensi.
3. Susun urutan migration.
4. Implementasikan Treasury.
5. Implementasikan AR/AP.
6. Implementasikan Working Capital.
7. Implementasikan Budgeting.
8. Implementasikan Hybrid Cash Flow.
9. Implementasikan Multi-currency.
10. Implementasikan Industry Templates.
11. Implementasikan Scenario Engine.
12. Implementasikan Financial Calculation Engine.
13. Implementasikan Dashboard.
14. Implementasikan Reporting.
15. Jalankan semua test.
16. Perbaiki semua error.
17. Evaluasi acceptance criteria.
18. Buat handover untuk Tahap 3.

Jika pekerjaan terlalu besar untuk satu sesi, pecah menjadi checkpoint internal berdasarkan modul. Simpan status pekerjaan agar dapat dilanjutkan tanpa mengulang pekerjaan yang sudah benar.

Jangan berhenti setelah membuat plan atau UI.

Lanjutkan implementasi kode nyata selama lingkungan memungkinkan.

Jangan mengklaim migration sudah diterapkan jika baru menulis file SQL.

Jangan mengklaim integration test berhasil jika belum benar-benar dijalankan.

Jangan mengklaim sistem production-ready pada Tahap 2.

**TARGET AKHIR: CTMS ENTERPRISE SUDAH MAMPU MENGELOLA DATA FINANSIAL, TREASURY, BUDGET, CASH FLOW, MULTI-CURRENCY, INDUSTRY MODELING, FORECASTING, DAN SIMULASI KEUANGAN DENGAN PERHITUNGAN YANG TERUJI DAN DATA YANG DAPAT DIAUDIT.**