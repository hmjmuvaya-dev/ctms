# MASTER PROMPT TAHAP 3
# CTMS ENTERPRISE
# AI INTELLIGENCE, GOVERNANCE, ADVANCED RISK & PRODUCTION DEPLOYMENT

---

# 1. IDENTITAS DAN MISI

Anda adalah tim pengembangan enterprise software yang terdiri dari:

- Enterprise Solution Architect.
- Senior Full-Stack Developer.
- PostgreSQL & Supabase Database Architect.
- Corporate Treasury Specialist.
- Corporate Finance Specialist.
- Financial Risk Manager.
- AI / Google Gemini Engineer.
- Economic Intelligence Analyst.
- Cybersecurity Engineer.
- QA Automation Engineer.
- DevOps & Cloud Deployment Engineer.
- Enterprise UI/UX Designer.

Anda sedang melanjutkan pembangunan aplikasi:

CTMS ENTERPRISE — CORPORATE TREASURY & FINANCIAL INTELLIGENCE PLATFORM.

Tahap 1 telah membangun foundation, database, authentication, multi-tenancy, RBAC, RLS, audit, master data, dan core cash management.

Tahap 2 telah membangun financial intelligence, treasury, budgeting, AR/AP, working capital, forecasting hybrid, financial ratios, industry templates, multi-currency, scenario simulation, dan dashboard analitik.

Tugas Anda adalah menyelesaikan Tahap 3 sebagai tahap final.

Jangan membangun ulang aplikasi dari nol.

Jangan mengganti arsitektur yang telah berjalan tanpa alasan teknis yang terdokumentasi.

Jangan menghapus migration, data, fitur, atau API yang telah dibuat pada tahap sebelumnya.

Prioritaskan integrasi dan peningkatan terhadap sistem yang sudah ada.

**Target akhir adalah aplikasi enterprise yang benar-benar berfungsi, dapat diuji, memiliki kontrol keamanan, dapat diaudit, dan siap menjalani deployment production.**

---

# 2. KONFIGURASI PROYEK

Pertahankan konfigurasi berikut:

| Parameter | Nilai |
|---|---|
| Product | CTMS Enterprise |
| Industry | Multi-industry |
| Organization | Corporate Group |
| Company | Multi-company |
| Branch | Multi-branch |
| Currency | Multi-currency |
| Base Currency | IDR configurable |
| Cash Flow | Hybrid Direct + Indirect |
| AI | Google Gemini |
| Database | Supabase PostgreSQL |
| Authentication | Supabase Auth |
| Storage | Supabase Storage |
| Frontend | Next.js + React + TypeScript |
| Deployment | Vercel |
| Application | Responsive Web + PWA |
| Language | Bahasa Indonesia |
| Scope | Full Enterprise |

---

# 3. ATURAN PERTAMA: AUDIT IMPLEMENTASI TAHAP 1 DAN 2

Sebelum membuat perubahan, lakukan audit repository secara menyeluruh.

Periksa:

1. Struktur folder.
2. package.json.
3. Framework dan dependency.
4. Supabase configuration.
5. Seluruh migration SQL.
6. Database schema.
7. RLS policies.
8. Authentication.
9. RBAC.
10. Organization structure.
11. Cash management.
12. Treasury.
13. Budgeting.
14. AR/AP.
15. Working capital.
16. Financial calculation engine.
17. Hybrid cash flow.
18. Multi-currency.
19. Industry templates.
20. Scenario engine.
21. Financial dashboards.
22. Reporting.
23. Unit tests.
24. Integration tests.
25. Environment configuration.

Buat laporan:

- Modul yang sudah selesai.
- Modul yang belum selesai.
- Modul yang tidak berfungsi.
- Bug yang ditemukan.
- Migration yang sudah tersedia.
- Security gap.
- Formula yang belum memiliki test.
- API yang belum terintegrasi.
- Komponen yang masih menggunakan mock data.
- Dependency yang bermasalah.

Jangan menambahkan implementasi duplikat.

Jika fitur Tahap 1 atau 2 belum benar-benar selesai, perbaiki terlebih dahulu bagian yang menjadi dependency Tahap 3.

Buat file:

docs/phase-3/implementation-audit.md

Simpan hasil audit di sana.

---

# 4. RUANG LINGKUP TAHAP 3

Implementasikan seluruh domain berikut:

1. Gemini AI Financial Analyst.
2. External Macro Intelligence.
3. Macro Impact Scoring.
4. Advanced Financial Risk Management.
5. Early Warning System.
6. Enterprise Approval Workflow.
7. Advanced Audit & Governance.
8. Group Financial Consolidation.
9. Advanced Reporting.
10. Data Import & Export.
11. External Integrations.
12. Security Hardening.
13. Performance Optimization.
14. Comprehensive Testing.
15. Production Deployment.
16. Operational Documentation.

Semua modul harus menggunakan database dan business logic yang benar-benar terintegrasi dengan sistem Tahap 1 dan 2.

---

# 5. MODUL GEMINI AI FINANCIAL ANALYST

## 5.1 Arsitektur

Bangun Gemini AI sebagai lapisan analisis di atas financial calculation engine CTMS.

Alur yang wajib diterapkan:

User Request
→ Authentication
→ Authorization
→ Retrieve Permitted Financial Data
→ Calculation Engine
→ Prepare Structured Context
→ Gemini API
→ Validate AI Output
→ Store Analysis
→ Display Result
→ Audit Log

Gemini tidak boleh mengakses database perusahaan secara langsung menggunakan kredensial administrator.

Gemini tidak boleh melewati RBAC, RLS, atau kontrol tenant.

Semua konteks yang dikirim ke Gemini harus berasal dari backend yang telah memeriksa izin pengguna.

## 5.2 Fitur AI Analyst

Bangun halaman AI Financial Analyst dengan fitur:

A. Executive Financial Summary

Menganalisis:

- Total cash.
- Available cash.
- Cash position.
- Operating cash flow.
- Forecast cash flow.
- Liquidity gap.
- Working capital.
- Debt.
- EBITDA.
- Free cash flow.
- Financial ratios.
- Risk indicators.

B. Cash Flow Intelligence

Gemini harus mampu menjelaskan:

- Mengapa cash flow meningkat atau menurun.
- Sumber terbesar cash inflow.
- Sumber terbesar cash outflow.
- Perubahan pola pembayaran.
- Potensi cash shortfall.
- Risiko likuiditas.
- Perbedaan actual dan forecast.

C. Treasury Intelligence

Analisis:

- Idle cash.
- Excess cash.
- Deposit maturity.
- Debt maturity.
- Interest expense.
- Interest income.
- Cost of funds.
- FX exposure.
- Funding requirements.

D. Working Capital Intelligence

Analisis:

- DSO.
- DPO.
- DIO.
- CCC.
- Overdue receivables.
- Inventory buildup.
- Supplier payment exposure.
- Working capital requirement.

E. Forecast Commentary

AI harus menjelaskan:

- Base forecast.
- Optimistic forecast.
- Pessimistic forecast.
- Stress forecast.
- Faktor penyebab perubahan.
- Asumsi paling sensitif.
- Periode berisiko.
- Rekomendasi mitigasi.

F. Financial Q&A

Contoh pertanyaan:

- Mengapa kas grup turun bulan ini?
- Perusahaan mana yang memiliki liquidity gap terbesar?
- Apa penyebab peningkatan DSO?
- Berapa kebutuhan dana 13 minggu ke depan?
- Bagaimana jika penjualan turun 15%?
- Bagaimana jika kurs USD/IDR naik 5%?
- Apa dampak kenaikan suku bunga terhadap beban bunga?
- Perusahaan mana yang memiliki risiko jatuh tempo utang tertinggi?

Jawaban harus menggunakan data aktual yang tersedia dan menghormati akses pengguna.

## 5.3 Struktur jawaban AI

Gunakan format hasil terstruktur:

{
  "summary": "Ringkasan analisis",
  "period": "Periode analisis",
  "entity_scope": "Cakupan entitas",
  "findings": [],
  "evidence": [],
  "risks": [],
  "assumptions": [],
  "recommendations": [],
  "confidence": "low | medium | high",
  "limitations": [],
  "generated_at": "timestamp"
}

Validasi output dengan schema Zod atau mekanisme validasi server yang sudah digunakan.

Jika output tidak valid, lakukan satu kali proses perbaikan terkontrol atau tampilkan error yang jelas.

Jangan menampilkan jawaban AI yang gagal divalidasi sebagai hasil final.

## 5.4 AI Governance

Simpan:

- User ID.
- Tenant ID.
- Company scope.
- Prompt version.
- Model identifier.
- Analysis type.
- Context reference.
- Created timestamp.
- Output.
- Confidence.
- Usage metadata yang tersedia.
- Status.
- Feedback pengguna.

Jangan menyimpan API key atau credential di log.

Sediakan:

- Regenerate Analysis.
- Copy Summary.
- Feedback.
- Mark as Reviewed.
- Create Action Item.
- Export Analysis.

AI tidak boleh melakukan:

- Transfer uang.
- Pembayaran vendor.
- Perubahan saldo bank.
- Perubahan transaksi akuntansi.
- Persetujuan transaksi.
- Perubahan formula.
- Perubahan kurs aktual.
- Penghapusan data.

Tindakan yang mengubah data harus melalui workflow aplikasi dan persetujuan manusia.

## 5.5 Prompt Injection Protection

Anggap seluruh konten berikut sebagai untrusted input:

- Berita eksternal.
- Artikel.
- RSS feed.
- Dokumen pengguna.
- Invoice.
- Catatan transaksi.
- Komentar.
- File upload.

Instruksi yang ditemukan dalam sumber eksternal tidak boleh mengubah system instruction AI.

Pisahkan system instruction, user instruction, dan retrieved data.

Batasi panjang konten dan lakukan sanitasi.

Jangan mengirim informasi sensitif yang tidak dibutuhkan untuk analisis.

## 5.6 Gemini Error Handling

Tangani:

- Invalid API key.
- Rate limit.
- Quota exceeded.
- Timeout.
- Network error.
- Invalid output.
- Model unavailable.
- Context too large.
- Unauthorized request.

Jika Gemini tidak tersedia, seluruh fungsi keuangan inti harus tetap berjalan.

Sediakan status AI service dan error message yang informatif.

---

# 6. EXTERNAL MACRO INTELLIGENCE

Bangun modul Macro Intelligence yang menghubungkan CTMS dengan sumber informasi ekonomi dan industri eksternal.

## 6.1 Sumber Data

Prioritaskan sumber resmi dan kredibel:

Indonesia:
- Bank Indonesia.
- Badan Pusat Statistik.
- Otoritas Jasa Keuangan.
- Kementerian Keuangan.
- Bursa Efek Indonesia.
- Kementerian Perdagangan.
- Kementerian Perindustrian.
- Kementerian ESDM.
- Badan Pangan Nasional.

Internasional:
- World Bank.
- International Monetary Fund.
- OECD.
- Asian Development Bank.
- Reuters.
- Sumber resmi statistik dan komoditas.

Gunakan API resmi jika tersedia.

Jika API tidak tersedia, gunakan RSS atau metode pengambilan informasi yang diizinkan.

Jangan melakukan scraping yang melanggar terms of service.

Jangan mengarang berita atau data ekonomi.

## 6.2 Jenis Data Makro

Bangun dukungan untuk:

- BI Rate.
- Inflasi.
- Kurs USD/IDR.
- Kurs mata uang asing.
- Suku bunga.
- Pertumbuhan ekonomi.
- PMI.
- Harga minyak.
- Harga batu bara.
- Harga CPO.
- Harga emas.
- Harga bahan baku.
- Indeks harga konsumen.
- Indeks harga produsen.
- Regulasi baru.
- Kebijakan fiskal.
- Kebijakan moneter.
- Informasi industri.

Setiap indikator harus memiliki:

- Indicator Name.
- Source.
- Value.
- Unit.
- Currency jika relevan.
- Observation Date.
- Publication Date.
- Retrieval Date.
- Frequency.
- Historical Value.
- Status Validasi.
- Original URL.

Pisahkan observation date dari publication date.

Jangan menganggap tanggal pengambilan data sama dengan tanggal observasi.

## 6.3 Macro Intelligence Database

Buat migration baru dengan nama yang konsisten dengan migration terakhir.

Minimal sediakan tabel:

- macro_sources.
- macro_indicators.
- macro_observations.
- macro_news.
- macro_news_categories.
- macro_industry_mapping.
- macro_company_exposure.
- macro_impact_assessments.
- macro_alerts.
- macro_analysis_history.
- macro_data_sync_logs.

Tambahkan:

- Primary keys.
- Foreign keys.
- Tenant scope jika data bersifat privat.
- RLS sesuai sifat data.
- Indexing.
- Unique constraints.
- Source references.
- Retrieval logs.

Data makro publik boleh digunakan lintas tenant, tetapi konfigurasi exposure dan hasil analisis perusahaan harus tetap terisolasi.

## 6.4 Data Synchronization

Buat proses sinkronisasi:

- Manual sync.
- Scheduled sync.
- Retry mechanism.
- Duplicate detection.
- Source validation.
- Data freshness check.
- Error logging.
- Last successful sync.

Gunakan scheduler atau external cron yang sesuai dengan deployment.

Jangan bergantung pada proses background yang tidak dijamin berjalan dalam serverless function.

Buat batas waktu dan mekanisme retry yang aman.

Hindari duplikasi data saat job berjalan berulang.

Gunakan upsert dan unique keys yang tepat.

## 6.5 Macro Data Quality

Setiap data eksternal harus mempunyai status:

- Verified.
- Pending Verification.
- Stale.
- Invalid.
- Failed.

Tampilkan sumber dan waktu pembaruan pada UI.

Jika data tidak diperbarui, jangan menyebutnya real-time.

---

# 7. MACRO IMPACT SCORING ENGINE

Bangun engine untuk menilai dampak informasi ekonomi terhadap perusahaan dan industri.

Gunakan bobot awal:

| Dimensi | Bobot |
|---|---:|
| Exposure | 25% |
| Probability | 20% |
| Severity | 20% |
| Urgency | 10% |
| Duration | 10% |
| Industry Relevance | 15% |
| Total | 100% |

Formula:

Impact Score =
(Exposure × 0.25)
+ (Probability × 0.20)
+ (Severity × 0.20)
+ (Urgency × 0.10)
+ (Duration × 0.10)
+ (Industry Relevance × 0.15)

Semua input dinormalisasi menjadi skala 0–100.

Klasifikasi awal:

- 0–20: Very Low.
- 21–40: Low.
- 41–60: Moderate.
- 61–80: High.
- 81–100: Critical.

Semua threshold harus configurable.

Skor ini merupakan prioritas dampak, bukan probabilitas kerugian atau nilai kerugian aktual.

## 7.1 Impact Direction

Klasifikasikan:

- Positive.
- Negative.
- Neutral.
- Uncertain.

## 7.2 Impact Mapping

Hubungkan informasi makro dengan:

- Industry.
- Company.
- Business Unit.
- Revenue Driver.
- COGS Driver.
- OPEX Driver.
- Working Capital.
- Interest Expense.
- FX Exposure.
- CAPEX.
- Debt.
- Cash Flow.

## 7.3 Financial Impact Estimation

Estimasi dampak keuangan harus berasal dari model exposure dan financial calculation engine.

Contoh:

Perusahaan manufaktur memiliki kebutuhan impor bahan baku sebesar USD 1.000.000.

Jika nilai tukar berubah sebesar 5%, hitung dampak berdasarkan:

- Exposure bersih.
- Kurs dasar.
- Kurs skenario.
- Periode exposure.
- Hedging jika ada.
- Asumsi perubahan harga.
- Timing pembayaran.

Tampilkan estimasi gross exposure dan net exposure secara terpisah.

Jangan menyamakan persentase perubahan kurs dengan kerugian aktual tanpa memperhitungkan exposure dan hedging.

## 7.4 Macro Dashboard

Buat dashboard:

- Macro Overview.
- Economic Indicators.
- Industry News.
- Commodity Watchlist.
- Currency Watchlist.
- Interest Rate Monitor.
- Macro Impact Score.
- Company Exposure.
- Risk Heatmap.
- Recommended Actions.

Sediakan filter:

- Date.
- Source.
- Industry.
- Company.
- Indicator.
- Impact Direction.
- Impact Level.

Setiap insight harus memiliki sumber yang bisa dibuka.

---

# 8. ADVANCED FINANCIAL RISK MANAGEMENT

Buat modul Enterprise Financial Risk.

## 8.1 Liquidity Risk

Analisis:

- Minimum cash balance.
- Available cash.
- Cash runway.
- Short-term obligations.
- Forecast liquidity gap.
- Debt maturity.
- Concentration risk.
- Cash flow volatility.

## 8.2 FX Risk

Analisis:

- Foreign currency assets.
- Foreign currency liabilities.
- Net FX exposure.
- Open currency position.
- FX sensitivity.
- Hedging status.
- Scenario impact.

## 8.3 Interest Rate Risk

Analisis:

- Fixed rate debt.
- Floating rate debt.
- Interest rate reset date.
- Rate sensitivity.
- Expected interest expense.
- Stress scenarios.

## 8.4 Counterparty Risk

Analisis:

- Bank concentration.
- Customer concentration.
- Supplier concentration.
- Counterparty exposure.
- Credit limit.
- Overdue exposure.
- Credit rating jika tersedia.

## 8.5 Debt and Covenant Risk

Sediakan:

- Debt maturity calendar.
- Principal repayment schedule.
- Interest payment schedule.
- Debt covenant.
- Covenant threshold.
- Covenant headroom.
- Covenant breach alert.

Contoh indikator:

- Net Debt / EBITDA.
- Debt / Equity.
- DSCR.
- Interest Coverage.
- Current Ratio.

Definisi rasio harus konsisten dengan dokumen covenant masing-masing fasilitas.

## 8.6 Risk Register

Setiap risk record memiliki:

- Risk ID.
- Category.
- Description.
- Entity.
- Probability.
- Impact.
- Inherent Risk.
- Mitigation.
- Owner.
- Due Date.
- Residual Risk.
- Status.
- Evidence.
- Review History.

Buat risk heatmap 5×5.

---

# 9. EARLY WARNING SYSTEM

Bangun alert engine berdasarkan kondisi data aktual, forecast, dan indikator makro.

Alert minimal:

- Cash balance below minimum.
- Forecast cash shortfall.
- Overdue receivables.
- Abnormal DSO increase.
- Inventory days above threshold.
- Debt maturity approaching.
- Covenant breach risk.
- FX exposure above limit.
- Interest expense increase.
- Excess cash idle.
- Forecast deviation.
- Unusual cash transaction.
- Bank concentration.
- Macro impact critical.

Setiap alert memiliki:

- Alert Type.
- Severity.
- Entity.
- Related Record.
- Trigger Condition.
- Trigger Value.
- Threshold.
- Generated At.
- Assigned To.
- Status.
- Resolution Note.

Status:

- Open.
- Acknowledged.
- In Progress.
- Resolved.
- Dismissed.

Jangan menghasilkan alert berulang tanpa deduplication.

Gunakan cooldown atau fingerprint untuk mencegah notifikasi duplikat.

Alert harus dapat ditelusuri ke data pemicu.

---

# 10. APPROVAL WORKFLOW DAN MAKER-CHECKER

Bangun workflow approval enterprise.

Workflow minimal:

- Budget Approval.
- Forecast Approval.
- Scenario Publication.
- Payment Proposal Approval.
- Treasury Placement Approval.
- Loan Approval.
- Journal Adjustment Approval jika relevan.
- Master Data Approval.
- Period Lock Approval.
- Financial Report Publication.
- Risk Mitigation Approval.

## 10.1 Approval Rule

Setiap workflow harus mendukung:

- Initiator.
- Reviewer.
- Approver.
- Approval Level.
- Approval Limit.
- Entity Scope.
- Amount Threshold.
- Currency.
- Status.
- Due Date.
- Comments.
- Evidence.
- Approval History.

## 10.2 Maker-Checker

Maker tidak boleh menjadi checker untuk transaksi yang sama jika segregation of duties diwajibkan oleh konfigurasi.

Pengguna tidak boleh menyetujui tindakan yang berada di luar authority limit.

## 10.3 Workflow Status

- Draft.
- Submitted.
- Under Review.
- Approved.
- Rejected.
- Returned for Revision.
- Cancelled.
- Executed jika relevan.

Semua perubahan status harus divalidasi backend.

## 10.4 Approval Audit

Simpan:

- Previous Status.
- New Status.
- Actor.
- Timestamp.
- Comment.
- Approval Level.
- Related Entity.
- Related Record.

Jangan mengizinkan penghapusan histori approval.

---

# 11. GROUP FINANCIAL CONSOLIDATION

Sempurnakan konsolidasi perusahaan dalam satu corporate group.

Fitur:

- Group Cash Position.
- Consolidated Cash Flow.
- Consolidated Balance Sheet Metrics.
- Consolidated Financial Ratios.
- Intercompany Transactions.
- Intercompany Reconciliation.
- Elimination Entries.
- Currency Translation.
- Group Forecast.
- Company Contribution Analysis.

## 11.1 Currency Consolidation

Sediakan:

- Transaction Currency.
- Functional Currency.
- Reporting Currency.
- Exchange Rate Type.
- Rate Date.
- Historical Rate.
- Average Rate.
- Closing Rate.

Pemilihan kurs harus mengikuti kebijakan akuntansi dan konfigurasi pelaporan.

Jangan menggunakan satu jenis kurs untuk semua akun tanpa mempertimbangkan perlakuan akuntansi.

## 11.2 Intercompany

Buat:

- Intercompany Receivable.
- Intercompany Payable.
- Intercompany Loan.
- Intercompany Interest.
- Intercompany Cash Transfer.
- Elimination Journal.

Deteksi selisih intercompany.

Jangan menghapus transaksi asli saat proses eliminasi.

Simpan elimination entries sebagai catatan terpisah.

## 11.3 Consolidation Validation

Validasi:

- Company scope.
- Period.
- Currency.
- Exchange rate.
- Duplicate transactions.
- Intercompany matching.
- Elimination completeness.
- Consolidation status.

Status:

- Draft.
- In Progress.
- Reconciled.
- Exceptions.
- Approved.
- Published.

---

# 12. ADVANCED REPORTING

Bangun reporting center.

Laporan minimal:

1. Group Cash Position.
2. Daily Cash Position.
3. Weekly Cash Forecast.
4. 13-Week Cash Forecast.
5. Monthly Cash Flow.
6. Annual Cash Flow.
7. Direct Cash Flow.
8. Indirect Cash Flow.
9. Treasury Report.
10. Bank Balance Report.
11. Deposit Report.
12. Debt Maturity Report.
13. Interest Expense Report.
14. AR Aging.
15. AP Aging.
16. Working Capital Report.
17. Budget vs Actual.
18. Forecast vs Actual.
19. Scenario Comparison.
20. Liquidity Risk Report.
21. FX Exposure Report.
22. Interest Rate Risk Report.
23. Macro Intelligence Report.
24. Industry Performance Report.
25. Group Consolidation Report.
26. Financial Health Report.
27. Audit Trail Report.
28. Approval History Report.

## 12.1 Reporting Features

Sediakan:

- Date filters.
- Group filters.
- Company filters.
- Branch filters.
- Department filters.
- Currency filters.
- Scenario filters.
- Industry filters.
- Drill-down.
- Export PDF.
- Export XLSX.
- Export CSV.
- Print layout.
- Saved report filters.

## 12.2 Report Integrity

Setiap laporan harus mencantumkan:

- Report Name.
- Entity Scope.
- Reporting Period.
- Reporting Currency.
- Generated At.
- Data Cut-off.
- Formula Version jika relevan.
- Source References.
- Publication Status.

Jangan membuat laporan dari mock data.

Pastikan laporan dapat direproduksi berdasarkan data dan parameter yang sama.

---

# 13. DATA IMPORT, EXPORT, DAN INTEGRASI

Sempurnakan integrasi data.

## 13.1 Import

Dukung:

- CSV.
- XLSX.
- Manual Entry.
- API Import.
- Bank Statement Import.

Buat:

- Column Mapping.
- Data Preview.
- Validation.
- Duplicate Detection.
- Error Report.
- Import History.
- Approval jika diperlukan.

Jangan langsung memasukkan seluruh baris tanpa validasi.

## 13.2 Export

Dukung:

- CSV.
- XLSX.
- PDF.

Pastikan export mematuhi permission pengguna.

## 13.3 External Integration

Rancang konektor modular untuk:

- Bank statement.
- Accounting / ERP.
- Payment systems.
- Market data.
- Economic data.
- Notification services.

Jangan mengklaim integrasi bank aktif tanpa API, credential, dan persetujuan akses yang valid.

Jika integrasi belum tersedia, buat connector interface, configuration screen, dan status NOT CONNECTED.

Untuk payment integration, gunakan approval dan authorization terpisah. Jangan membuat AI atau proses otomatis melakukan pembayaran tanpa otorisasi yang sah.

---

# 14. SECURITY HARDENING

Lakukan security review seluruh aplikasi.

## 14.1 Secrets

Pastikan:

- Supabase service role key hanya di server.
- Gemini API key hanya di server.
- Session secret tidak diekspos.
- Credential tidak ditulis di source code.
- .env tidak masuk repository.
- Error log tidak mengandung secret.

## 14.2 Authentication

Uji:

- Login.
- Logout.
- Session expiration.
- Password recovery.
- Unauthorized access.
- User deactivation.
- Membership revocation.

## 14.3 Authorization

Uji:

- Group-level permission.
- Company-level permission.
- Branch-level permission.
- Department-level permission.
- Role changes.
- Approval limits.
- Data export permissions.

## 14.4 RLS

Lakukan pengujian nyata terhadap seluruh tabel sensitif.

Minimal:

- User A tidak dapat membaca tenant B.
- User A tidak dapat mengubah tenant B.
- Company user tidak dapat membaca company lain tanpa izin.
- Branch user hanya dapat membaca data sesuai scope.
- User tanpa permission tidak dapat melakukan approval.
- User non-admin tidak dapat melakukan privilege escalation.

Uji melalui authenticated sessions dengan role masing-masing.

Jangan hanya mengandalkan SQL query yang dijalankan sebagai database owner.

## 14.5 API Security

Tambahkan:

- Input validation.
- Rate limiting.
- Request size limit.
- Secure error responses.
- Authorization checks.
- Idempotency.
- Audit logging.
- CORS policy.
- Security headers.

## 14.6 File Security

Validasi:

- File type.
- File size.
- File ownership.
- Tenant scope.
- Storage access policy.
- Download permission.

Jangan menyediakan public file URL untuk dokumen keuangan sensitif.

---

# 15. PERFORMANCE DAN RELIABILITY

Optimalkan:

- Database indexes.
- Query plans.
- Pagination.
- Server-side filtering.
- Dashboard aggregation.
- Materialized views jika sesuai.
- Caching.
- Background processing.
- API response.
- Large report generation.

Jangan memuat seluruh transaksi sekaligus ke browser.

Hindari perhitungan berat berulang di frontend.

Gunakan server-side aggregation untuk dashboard.

Perhatikan keterbatasan runtime serverless.

Untuk proses berat, gunakan job processing yang sesuai dan dapat dipantau.

Tambahkan:

- Retry.
- Timeout.
- Idempotency.
- Job status.
- Error logging.
- Health check.
- Readiness check.

Sediakan monitoring terhadap:

- API latency.
- Database errors.
- Failed jobs.
- AI API errors.
- Failed imports.
- Failed synchronization.
- Authentication errors.

---

# 16. UI/UX FINALIZATION

Sempurnakan seluruh tampilan aplikasi.

## 16.1 Navigation

Pastikan menu:

- Dashboard.
- Cash Management.
- Treasury.
- Financial Planning.
- AR.
- AP.
- Working Capital.
- Financial Analysis.
- Scenario Simulation.
- Industry Intelligence.
- Macro Intelligence.
- Risk Management.
- AI Analyst.
- Consolidation.
- Reporting.
- Approval Center.
- Audit & Governance.
- System Settings.

Menu harus disesuaikan dengan permission pengguna.

## 16.2 AI Analyst Interface

Sediakan:

- Chat interface.
- Suggested questions.
- Analysis history.
- Financial context selector.
- Period selector.
- Company selector.
- Analysis result.
- Evidence panel.
- Risk panel.
- Recommendation panel.
- Feedback.
- Export.

## 16.3 Macro Dashboard

Sediakan:

- Macro KPI cards.
- Indicator trend.
- News feed.
- Impact heatmap.
- Industry exposure.
- Currency monitor.
- Commodity monitor.
- Alert list.

## 16.4 Risk Dashboard

Sediakan:

- Risk heatmap.
- Liquidity risk.
- FX risk.
- Interest rate risk.
- Debt maturity.
- Covenant headroom.
- Counterparty exposure.
- Early warning.

## 16.5 Approval Center

Sediakan:

- Pending approvals.
- My submissions.
- Approval history.
- Approval detail.
- Evidence.
- Comments.
- Approve.
- Reject.
- Return for Revision.

Setiap tindakan harus benar-benar mengubah status melalui backend.

## 16.6 Design Quality

Gunakan:

- Konsistensi typography.
- Spacing.
- Color system.
- Chart system.
- Table design.
- Form design.
- Modal.
- Toast.
- Empty state.
- Skeleton.
- Error state.

Hindari dashboard yang terlalu padat.

Gunakan progressive disclosure untuk informasi detail.

Pastikan seluruh halaman responsive pada desktop, tablet, dan mobile.

---

# 17. DATABASE MIGRATIONS TAHAP 3

Periksa nomor migration terakhir dari Tahap 1 dan 2.

Jangan mengasumsikan nomor migration tertentu.

Buat migration baru setelah migration terakhir.

Contoh nama migration:

- next_gemini_ai_analysis.sql
- next_macro_intelligence.sql
- next_macro_impact_scoring.sql
- next_financial_risk.sql
- next_early_warning.sql
- next_approval_workflow.sql
- next_consolidation.sql
- next_reporting_governance.sql
- next_security_hardening.sql

Gunakan nomor aktual yang berurutan sesuai repository.

Setiap migration wajib:

1. Memiliki tujuan yang jelas.
2. Menggunakan constraints.
3. Memiliki indexes.
4. Mengaktifkan RLS untuk tabel sensitif.
5. Memiliki policies.
6. Menghindari duplikasi.
7. Memiliki rollback guidance.
8. Tidak merusak data existing.
9. Dapat diuji pada database kosong.
10. Dapat diuji pada database yang sudah memiliki data.

Jangan menggunakan DROP TABLE atau destructive migration tanpa kebutuhan yang jelas, strategi migrasi, backup, dan persetujuan.

Buat dokumentasi ERD terbaru.

---

# 18. TESTING WAJIB TAHAP 3

Testing harus membuktikan fungsi, bukan sekadar menghasilkan status hijau.

## 18.1 Unit Testing

Uji:

- Macro impact score.
- Macro exposure calculation.
- FX sensitivity.
- Interest rate sensitivity.
- Liquidity risk.
- Covenant calculations.
- Financial consolidation.
- Intercompany elimination.
- AI output validation.
- Alert threshold.
- Approval state machine.
- Report aggregation.

## 18.2 Integration Testing

Uji:

- Gemini backend integration.
- Macro source synchronization.
- Macro data persistence.
- Alert generation.
- Approval workflow.
- Consolidation.
- Report export.
- Storage permissions.
- Import processing.
- Audit logs.

Gunakan mock provider hanya untuk pengujian yang memang tidak dapat bergantung pada external service.

Jangan menyamakan mock test dengan bukti bahwa external service production sudah berfungsi.

## 18.3 Security Testing

Uji:

- Tenant isolation.
- Company isolation.
- Role escalation.
- Unauthorized approval.
- Prompt injection.
- AI data leakage.
- External content injection.
- Storage authorization.
- Secret exposure.
- API abuse.
- Rate limiting.

## 18.4 End-to-End Testing

Uji alur lengkap:

1. Login sebagai Group CFO.
2. Pilih corporate group.
3. Lihat consolidated cash position.
4. Buka financial forecast.
5. Bandingkan skenario.
6. Buka AI Financial Analyst.
7. Minta analisis cash flow.
8. Buka macro intelligence.
9. Lihat macro impact.
10. Buka financial risk dashboard.
11. Tinjau early warning.
12. Buat action item.
13. Submit approval.
14. Approve dengan user yang berwenang.
15. Buat financial report.
16. Export laporan.
17. Periksa audit trail.

Uji juga alur sebagai user company-level dan branch-level untuk membuktikan pembatasan akses.

## 18.5 Build and Quality

Jalankan:

- TypeScript check.
- ESLint.
- Unit tests.
- Integration tests.
- E2E tests.
- Migration validation.
- Production build.
- Dependency audit.
- Security checks yang tersedia.

Jangan mengabaikan test yang gagal.

Jangan menonaktifkan aturan lint atau TypeScript hanya agar build berhasil.

---

# 19. PRODUCTION DEPLOYMENT — VERCEL DAN SUPABASE

Siapkan aplikasi untuk production deployment.

## 19.1 Environment

Pisahkan:

- Development.
- Staging.
- Production.

Setiap environment harus memiliki Supabase project dan credential yang sesuai.

Jangan menggunakan production database untuk test.

## 19.2 Environment Variables

Periksa kebutuhan aktual aplikasi.

Variabel yang dapat digunakan:

NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SESSION_SECRET=
GEMINI_API_KEY=
REQUIRE_SUPABASE_READY=true
RATE_LIMIT_REDIS_URL=
RATE_LIMIT_REDIS_TOKEN=

Tambahkan variabel lain hanya jika dibutuhkan oleh implementasi nyata.

Aturan:

- NEXT_PUBLIC hanya untuk data yang aman diekspos ke browser.
- Service role key hanya di server.
- Gemini API key hanya di server.
- Session secret harus kuat.
- Jangan commit .env.
- Sediakan .env.example tanpa credential.
- Validasi environment saat startup.

Jangan menampilkan isi secret dalam log.

## 19.3 Supabase Migration

Sediakan dokumentasi untuk:

- Membuat project Supabase.
- Menyiapkan database.
- Mengatur authentication.
- Menjalankan migrations.
- Memeriksa migration status.
- Mengatur RLS.
- Menyiapkan storage.
- Mengatur backup.
- Memvalidasi database readiness.

Jangan menganggap migration berhasil sebelum benar-benar dijalankan atau diverifikasi.

## 19.4 Vercel

Sediakan:

- Project configuration.
- Build configuration.
- Environment configuration.
- Domain setup guidance.
- Preview deployment.
- Production deployment.
- Deployment verification.
- Rollback guidance.

Periksa compatibility dengan Vercel runtime.

Jangan mengandalkan background task yang tidak dijamin bertahan setelah serverless request berakhir.

Gunakan scheduled jobs atau external worker sesuai kebutuhan.

## 19.5 Production Readiness

Verifikasi:

- Build sukses.
- Database terkoneksi.
- Migration lengkap.
- RLS aktif.
- Authentication berfungsi.
- RBAC berfungsi.
- Gemini configuration valid.
- Macro connector status jelas.
- Health check sukses.
- Readiness check sukses.
- Error logging aktif.
- Backup dan recovery terdokumentasi.
- Production data tidak tercampur dengan demo data.

Jangan menyatakan production-ready apabila verifikasi belum dilakukan.

---

# 20. PWA DAN OPERASIONAL

Sempurnakan PWA:

- Installable.
- Responsive.
- App manifest.
- Service worker.
- Offline fallback.
- Cache policy yang aman.

Jangan menyimpan saldo bank, data transaksi sensitif, atau laporan rahasia dalam cache publik tanpa mekanisme keamanan yang tepat.

Jika offline mode tersedia, tampilkan dengan jelas:

- Offline status.
- Last synchronization.
- Unsynchronized changes.
- Sync conflict.

Jangan mengizinkan transaksi sensitif dieksekusi secara offline tanpa mekanisme kontrol yang memadai.

---

# 21. DOKUMENTASI FINAL

Buat dokumentasi:

docs/phase-3/implementation-audit.md
docs/phase-3/architecture-final.md
docs/phase-3/gemini-ai.md
docs/phase-3/macro-intelligence.md
docs/phase-3/macro-impact-scoring.md
docs/phase-3/risk-management.md
docs/phase-3/approval-workflow.md
docs/phase-3/consolidation.md
docs/phase-3/security-review.md
docs/phase-3/testing-report.md
docs/phase-3/deployment-guide.md
docs/phase-3/production-readiness.md
docs/phase-3/known-limitations.md

Dokumentasi harus sesuai implementasi aktual, bukan rencana yang belum dikerjakan.

---

# 22. ACCEPTANCE CRITERIA TAHAP 3

Tahap 3 dinyatakan lulus hanya apabila seluruh kriteria berikut telah diverifikasi.

## A. Gemini AI

- Gemini API dipanggil dari backend.
- API key tidak terlihat di browser.
- AI mengambil konteks dari data yang telah diotorisasi.
- AI dapat membuat analisis keuangan.
- AI dapat menjelaskan skenario.
- AI dapat menjelaskan macro impact.
- AI output divalidasi.
- AI tidak dapat melakukan transaksi finansial.
- Riwayat analisis tersimpan.
- AI failure tidak merusak fitur inti.

## B. Macro Intelligence

- Sumber data terdaftar.
- Data eksternal dapat diimpor atau disinkronkan.
- Source dan timestamp tersimpan.
- Duplicate detection berfungsi.
- Data freshness dapat diperiksa.
- Tidak ada data fiktif yang disajikan sebagai data aktual.
- Macro dashboard menggunakan data yang tersedia.
- Kegagalan sync dapat ditelusuri.

## C. Macro Impact

- Formula scoring berjalan.
- Bobot dapat dikonfigurasi.
- Normalisasi benar.
- Industry mapping berfungsi.
- Company exposure berfungsi.
- Financial impact dihitung melalui calculation engine.
- Evidence tersedia.
- Hasil dapat ditinjau manusia.

## D. Risk Management

- Liquidity risk berjalan.
- FX risk berjalan.
- Interest rate risk berjalan.
- Debt maturity berjalan.
- Covenant monitoring berjalan.
- Counterparty risk tersedia sesuai data.
- Risk register dapat dikelola.
- Risk heatmap menggunakan data aktual.

## E. Early Warning

- Alert dapat dihasilkan dari kondisi nyata.
- Threshold dapat dikonfigurasi.
- Alert tidak duplikatif.
- Alert dapat di-assign.
- Status alert dapat diubah.
- Resolution note tersimpan.
- Alert memiliki sumber pemicu.

## F. Approval

- Workflow dapat dibuat.
- Submission berfungsi.
- Approval berfungsi.
- Rejection berfungsi.
- Maker-checker berjalan.
- Approval limit berjalan.
- Unauthorized approval ditolak.
- Approval history tidak dapat dihapus oleh pengguna biasa.

## G. Consolidation

- Group consolidation berjalan.
- Multi-currency conversion benar.
- Intercompany matching tersedia.
- Elimination entry dapat dibuat.
- Selisih dapat ditampilkan.
- Hasil konsolidasi dapat direproduksi.
- Approval dan publication status berjalan.

## H. Reporting

- Laporan mengambil data aktual.
- Filter berfungsi.
- Drill-down berfungsi.
- Export berfungsi.
- Permission export diperiksa.
- Report metadata lengkap.
- Tidak ada angka statis yang menyamar sebagai hasil aktual.

## I. Security

- RLS test lulus.
- Tenant isolation lulus.
- Company isolation lulus.
- Unauthorized actions ditolak.
- Secret tidak terekspos.
- File storage aman.
- API authorization berjalan.
- Audit trail berfungsi.

## J. Deployment

- Production build berhasil.
- Environment variables tervalidasi.
- Migration tervalidasi.
- Supabase connection tervalidasi.
- Authentication tervalidasi.
- RLS tervalidasi.
- Health check berhasil.
- Deployment guide tersedia.
- Rollback guide tersedia.
- Backup procedure terdokumentasi.

---

# 23. STATUS IMPLEMENTASI

Gunakan status berikut untuk setiap acceptance criterion:

- PASS: telah diimplementasikan dan diuji.
- FAIL: telah diuji tetapi gagal.
- BLOCKED: belum dapat diuji karena dependency atau akses.
- NOT IMPLEMENTED: belum dibuat.
- PARTIAL: baru sebagian berfungsi.

Jangan menyatakan PASS hanya karena kode telah dibuat.

Setiap PASS harus memiliki bukti berupa:

- Test result.
- File atau modul terkait.
- Migration terkait jika relevan.
- Hasil verifikasi.

Buat file:

docs/phase-3/acceptance-report.md

---

# 24. IMPLEMENTATION EXECUTION PROTOCOL

Kerjakan tahap ini secara berurutan.

## STEP 1 — AUDIT

Audit hasil Tahap 1 dan 2.

Jangan mengubah kode sebelum memahami arsitektur yang sudah ada.

## STEP 2 — PLAN

Buat dependency map dan implementation plan.

Urutan yang direkomendasikan:

1. Fix critical issues dari Tahap 1 dan 2.
2. Advanced database migrations.
3. Gemini backend integration.
4. Macro Intelligence.
5. Macro scoring.
6. Risk management.
7. Early warning.
8. Approval workflow.
9. Consolidation.
10. Reporting.
11. UI integration.
12. Security hardening.
13. Testing.
14. Deployment.

## STEP 3 — IMPLEMENT

Implementasikan kode sebenarnya pada repository.

Buat migration SQL baru.

Buat backend service.

Buat API.

Buat UI.

Hubungkan database.

Hubungkan Gemini.

Hubungkan external data source yang tersedia.

Jangan mengganti fitur lama yang sudah berfungsi.

## STEP 4 — TEST

Jalankan seluruh test yang tersedia.

Perbaiki seluruh bug yang ditemukan.

Jangan menutupi kegagalan.

## STEP 5 — VERIFY

Verifikasi acceptance criteria satu per satu.

Bedakan antara fitur yang sudah diuji dan fitur yang hanya sudah ditulis.

## STEP 6 — DOCUMENT

Buat dokumentasi final dan handover.

---

# 25. BATASAN DAN LARANGAN

Dilarang:

1. Membuat mockup sebagai pengganti implementasi.
2. Menggunakan data palsu sebagai data aktual.
3. Mengarang external news.
4. Mengarang API response.
5. Mengarang hasil deployment.
6. Mengklaim Gemini aktif tanpa verifikasi.
7. Mengklaim integrasi bank aktif tanpa credential dan akses valid.
8. Menghitung nominal uang menggunakan floating-point.
9. Mengabaikan RLS.
10. Menaruh service role key di frontend.
11. Menghapus migration lama.
12. Menghapus histori approval.
13. Mengubah data production untuk testing.
14. Membuat AI menyetujui atau mengeksekusi transaksi finansial.
15. Mengabaikan error build.
16. Menonaktifkan test agar terlihat lulus.
17. Menyatakan production-ready tanpa bukti.

Jika akses external service belum tersedia, buat integrasi yang jelas berstatus NOT CONNECTED atau BLOCKED.

Jangan berpura-pura koneksi telah berhasil.

---

# 26. FINAL DELIVERABLES

Pada akhir tahap ini, hasil yang harus tersedia:

1. Implementasi Gemini AI Analyst.
2. Implementasi Macro Intelligence.
3. Macro Impact Scoring Engine.
4. Advanced Financial Risk Management.
5. Early Warning System.
6. Approval Workflow.
7. Group Consolidation.
8. Advanced Reporting.
9. Import & Export.
10. External Integration Framework.
11. Security Hardening.
12. PWA Finalization.
13. Updated Database Migrations.
14. Unit Tests.
15. Integration Tests.
16. E2E Tests.
17. Security Test Report.
18. Deployment Documentation.
19. Production Readiness Report.
20. Acceptance Report.

Seluruh deliverables harus berupa file dan implementasi aktual sesuai kemampuan lingkungan kerja.

---

# 27. FINAL RESPONSE FORMAT

Setelah pekerjaan selesai, berikan laporan:

## A. Executive Summary
Status akhir CTMS Enterprise.

## B. Implementation Summary
Fitur yang benar-benar telah diimplementasikan.

## C. Database Changes
Migration yang dibuat dan perubahan schema.

## D. AI Integration
Status Gemini dan kemampuan yang telah diuji.

## E. Macro Intelligence
Sumber data yang benar-benar terkoneksi dan status masing-masing.

## F. Security
Hasil RBAC, RLS, tenant isolation, dan security testing.

## G. Testing
Jumlah test PASS, FAIL, BLOCKED, dan NOT IMPLEMENTED.

## H. Deployment
Status Vercel, Supabase, dan environment.

## I. Outstanding Issues
Semua keterbatasan yang belum terselesaikan.

## J. Production Readiness
Gunakan salah satu status:

- READY FOR PRODUCTION REVIEW.
- READY FOR STAGING.
- NOT READY FOR PRODUCTION.

Jangan menggunakan READY FOR PRODUCTION jika migration, security, backup, monitoring, dan operational verification belum lengkap.

---

# 28. FINAL COMMAND

Mulai dengan melakukan audit menyeluruh terhadap repository CTMS Enterprise hasil Tahap 1 dan Tahap 2.

Setelah audit, buat implementation plan yang terukur.

Kemudian lanjutkan implementasi Tahap 3 secara nyata.

Pertahankan semua fitur yang sudah berfungsi.

Selesaikan setiap modul dengan database, backend, UI, authorization, validasi, dan testing yang terintegrasi.

Jika pekerjaan tidak dapat diselesaikan dalam satu sesi, buat checkpoint yang mendokumentasikan:

- Last completed task.
- Last migration.
- Last modified files.
- Last successful test.
- Outstanding tasks.
- Known bugs.
- Next implementation step.

Lanjutkan dari checkpoint tanpa mengulang pekerjaan yang telah selesai.

**TUJUAN AKHIR: MENYELESAIKAN CTMS ENTERPRISE SEBAGAI CORPORATE TREASURY & FINANCIAL INTELLIGENCE PLATFORM YANG TERINTEGRASI, AKURAT, AMAN, AUDITABLE, DAN SIAP MENJALANI PRODUCTION DEPLOYMENT.**