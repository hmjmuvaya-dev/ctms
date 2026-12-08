# MASTER IMPLEMENTATION PROMPT — PHASE 1
# CTMS ENTERPRISE
# FOUNDATION & CORE ENTERPRISE

Anda harus menjalankan implementasi Tahap 1 dari proyek CTMS Enterprise berdasarkan seluruh aturan, arsitektur, dan standar pada MASTER SYSTEM DEVELOPMENT PROMPT.

Anda bukan sedang membuat prototype atau mockup.

Anda sedang membangun fondasi aplikasi enterprise yang benar-benar berfungsi dan akan menjadi dasar Tahap 2 dan Tahap 3.

## A. TUJUAN IMPLEMENTASI TAHAP 1

Bangun sistem dasar CTMS dengan kemampuan:

1. Project initialization dan konfigurasi teknis.
2. Supabase PostgreSQL integration.
3. Database migrations lengkap untuk fondasi enterprise.
4. Multi-tenant architecture.
5. Corporate group dan multi-company organization.
6. Authentication dan session management.
7. RBAC dan permission management.
8. PostgreSQL Row Level Security.
9. Audit trail.
10. Master data management.
11. Multi-currency foundation.
12. Bank account management.
13. Cash transaction management.
14. Cash position calculation.
15. Basic cash flow calculation.
16. Enterprise dashboard.
17. Responsive navigation dan UI design system.
18. Testing, validation, dan documentation.

Hasil akhir harus dapat dijalankan dan diverifikasi.

Jangan mengimplementasikan modul Tahap 2 atau Tahap 3 secara penuh. Namun, buat struktur database, service boundary, dan extension point agar modul berikutnya dapat ditambahkan tanpa membangun ulang fondasi.

---

# B. ATURAN SEBELUM IMPLEMENTASI

## B1. Inspect repository

Sebelum menulis atau mengubah kode:

1. Baca seluruh struktur repository.
2. Periksa package.json.
3. Periksa framework dan versi dependencies.
4. Periksa folder src/app atau struktur aplikasi yang digunakan.
5. Periksa seluruh konfigurasi Supabase.
6. Periksa database migrations yang sudah ada.
7. Periksa authentication implementation.
8. Periksa komponen UI yang sudah tersedia.
9. Periksa environment configuration.
10. Periksa test configuration.

Jika repository sudah memiliki aplikasi, lanjutkan dari struktur yang ada.

Jangan menginisialisasi ulang project yang sudah berjalan.

Jangan menghapus file atau migration lama tanpa alasan dan analisis dampak.

Buat laporan singkat hasil pemeriksaan sebelum melakukan perubahan.

## B2. Buat implementation plan

Sebelum coding, buat:

- Daftar modul.
- Daftar halaman.
- Daftar migration.
- Daftar tabel.
- Daftar relasi.
- Daftar RLS policies.
- Daftar roles dan permissions.
- Daftar API.
- Daftar services.
- Daftar test cases.
- Daftar acceptance criteria.

Setelah rencana disusun, lanjutkan implementasi. Jangan berhenti hanya pada rencana jika akses repository tersedia.

## B3. Konsistensi teknis

Gunakan:

- Next.js App Router.
- React.
- TypeScript strict.
- Supabase PostgreSQL.
- Supabase Auth.
- Supabase Storage bila diperlukan.
- Tailwind CSS.
- Reusable UI components.
- Zod validation.
- React Hook Form.
- TanStack Query atau pola data-fetching konsisten.
- Vitest atau Jest untuk unit testing.
- Playwright untuk E2E testing.

Jangan mengganti teknologi utama tanpa persetujuan.

---

# C. PROJECT INITIALIZATION

Siapkan project agar dapat dijalankan secara lokal dan di Vercel.

Implementasikan:

1. Application bootstrap.
2. TypeScript strict mode.
3. ESLint.
4. Formatting.
5. Environment validation.
6. Supabase client.
7. Supabase server client.
8. Authentication middleware atau server-side session handling.
9. Error handling.
10. Logging.
11. Reusable UI primitives.
12. Test setup.

Buat file konfigurasi yang sesuai, termasuk:

- package.json.
- tsconfig.json.
- next.config.ts atau konfigurasi sesuai versi Next.js.
- .env.example.
- README.md.
- Supabase configuration jika diperlukan.
- Test configuration.

Jangan membuat konfigurasi yang bertentangan dengan versi dependency aktual.

Sediakan scripts yang relevan, seperti:

- dev
- build
- start
- lint
- typecheck
- test
- test:e2e

Gunakan package manager yang sudah dipakai repository. Jangan mencampur lockfile.

## Environment variables

Dukung konfigurasi berikut:

NEXT_PUBLIC_SUPABASE_URL=
NEXT_PUBLIC_SUPABASE_ANON_KEY=
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_SERVICE_ROLE_KEY=
SESSION_SECRET=
REQUIRE_SUPABASE_READY=
RATE_LIMIT_REDIS_URL=
RATE_LIMIT_REDIS_TOKEN=

Untuk tahap ini, integrasi Redis bersifat extension point kecuali rate limiting sudah diperlukan oleh endpoint yang dibuat.

Aturan:

- Jangan menaruh service role key di browser.
- Jangan menggunakan NEXT_PUBLIC untuk secret.
- Validasi environment pada startup atau readiness check.
- Jangan memasukkan secret asli ke source code.
- Jangan membuat fallback ke data palsu ketika Supabase gagal.
- Jika konfigurasi database belum tersedia, tampilkan pesan konfigurasi yang jelas dan hentikan operasi database.

Buat .env.example tanpa nilai rahasia.

---

# D. DATABASE ARCHITECTURE

Bangun database PostgreSQL untuk multi-tenant corporate group.

Gunakan schema public kecuali ada alasan teknis kuat untuk memisahkan schema.

Gunakan UUID untuk primary key.

Gunakan NUMERIC untuk nominal uang.

Gunakan TIMESTAMPTZ untuk timestamp.

Gunakan DATE untuk tanggal akuntansi yang tidak membutuhkan waktu.

Gunakan CHAR(3) atau VARCHAR(3) dengan validasi ISO currency code untuk mata uang.

Gunakan foreign keys, unique constraints, check constraints, dan indexes.

Jangan menyimpan nilai finansial sebagai FLOAT atau DOUBLE PRECISION.

## D1. Migration plan

Buat migrations SQL bernomor dan dapat dijalankan berurutan.

Minimal:

0001_extensions_and_core_enums.sql
0002_tenant_and_group_schema.sql
0003_organization_structure.sql
0004_user_profiles_and_memberships.sql
0005_rbac_roles_permissions.sql
0006_fiscal_calendar_and_periods.sql
0007_currency_and_exchange_rates.sql
0008_financial_master_data.sql
0009_bank_accounts.sql
0010_cash_transactions.sql
0011_cash_position_snapshots.sql
0012_cash_flow_categories.sql
0013_audit_logs.sql
0014_approval_foundation.sql
0015_rls_helper_functions.sql
0016_rls_policies.sql
0017_indexes_and_constraints.sql
0018_seed_reference_data.sql

Boleh menambah migration apabila diperlukan.

Jangan memaksakan seluruh tabel dalam satu migration besar.

Setiap migration harus:

- Memiliki tujuan jelas.
- Dapat dijalankan secara berurutan.
- Memiliki constraints yang benar.
- Aman terhadap data yang sudah ada.
- Tidak menghapus data tanpa persetujuan.
- Memiliki dokumentasi.
- Dapat diuji pada database kosong.

Jangan mengedit migration yang telah digunakan pada environment bersama. Gunakan migration baru untuk perubahan selanjutnya.

Jika menggunakan Supabase CLI, pastikan migration kompatibel dengan workflow Supabase.

---

# E. MULTI-TENANT DAN ORGANIZATION STRUCTURE

Buat model organisasi dengan hierarki:

Corporate Group
  └── Company / Legal Entity
        ├── Business Unit
        ├── Branch
        ├── Department
        ├── Cost Center
        └── Profit Center

Satu tenant dapat mempunyai satu atau beberapa corporate group sesuai desain bisnis yang dipilih.

Tetapkan dengan jelas relasi tenant, group, dan company. Jangan membuat asumsi bahwa company yang berbeda otomatis berada pada tenant yang sama.

## E1. Tabel wajib

Buat tabel:

1. tenants
2. corporate_groups
3. companies
4. legal_entities
5. business_units
6. branches
7. departments
8. cost_centers
9. profit_centers
10. fiscal_years
11. fiscal_periods

Setiap entitas harus memiliki:

- id.
- tenant_id.
- code.
- name.
- status.
- created_at.
- updated_at.
- created_by bila relevan.

Gunakan unique constraint yang mempertimbangkan tenant dan parent scope.

Contoh:

UNIQUE (tenant_id, code)

Untuk tabel child, sesuaikan unique key dengan parent yang tepat.

## E2. Organization access

Dukung scope:

- Tenant.
- Group.
- Company.
- Branch.
- Department.

Pengguna dapat memperoleh akses pada lebih dari satu company jika diberi kewenangan.

Sistem harus dapat menentukan:

- Tenant aktif.
- Group aktif.
- Company aktif.
- Branch aktif.
- Scope yang diizinkan.

Buat organization selector di UI.

Jangan hanya menyimpan selected company di local storage dan memperlakukannya sebagai bukti otorisasi.

Seluruh akses tetap harus diverifikasi di server dan RLS.

## E3. Organization lifecycle

Dukung:

- Create.
- Read.
- Update.
- Activate.
- Deactivate.

Penghapusan organisasi yang sudah memiliki transaksi finansial harus dibatasi.

Gunakan status inactive atau archived jika diperlukan.

---

# F. AUTHENTICATION DAN USER MANAGEMENT

Gunakan Supabase Auth.

Implementasikan:

1. Login dengan email dan password.
2. Logout.
3. Session refresh.
4. Protected routes.
5. User profile.
6. Membership management.
7. Invitation workflow jika didukung konfigurasi Supabase.
8. Password reset.
9. Unauthorized page.
10. Session expiration handling.

Buat tabel:

- profiles
- tenant_memberships
- user_company_assignments
- user_branch_assignments

Gunakan auth.users sebagai identity provider.

Jangan membuat password management sendiri.

Jangan menyimpan password plaintext.

Buat profile provisioning yang aman ketika user terdaftar atau diundang.

Pastikan provisioning idempotent agar proses berulang tidak menghasilkan profile atau membership duplikat.

## F1. Login workflow

Alur:

1. User membuka halaman login.
2. User memasukkan email dan password.
3. Backend memverifikasi menggunakan Supabase Auth.
4. Sistem memuat profile dan membership.
5. Sistem memeriksa status user.
6. Sistem memeriksa tenant dan organization assignment.
7. User diarahkan ke dashboard sesuai aksesnya.

Jika user belum memiliki membership, tampilkan halaman akses belum diberikan.

Jangan otomatis memberikan akses Group Admin kepada user baru.

## F2. User administration

Admin yang berwenang dapat:

- Melihat user.
- Mengundang user.
- Mengaktifkan atau menonaktifkan membership.
- Mengatur company assignment.
- Mengatur branch assignment.
- Mengatur role.
- Melihat aktivitas user sesuai izin.

Semua perubahan hak akses harus tercatat dalam audit trail.

---

# G. RBAC DAN PERMISSION MANAGEMENT

Buat RBAC yang dapat dikembangkan.

## G1. Role awal

Buat role:

1. SUPER_ADMIN
2. GROUP_ADMIN
3. GROUP_CFO
4. COMPANY_CFO
5. FINANCE_DIRECTOR
6. TREASURY_MANAGER
7. FINANCE_MANAGER
8. FINANCIAL_CONTROLLER
9. ACCOUNTANT
10. AP_OFFICER
11. AR_OFFICER
12. BUDGET_ANALYST
13. RISK_MANAGER
14. AUDITOR
15. EXECUTIVE_VIEWER

Role tidak boleh menjadi satu-satunya mekanisme authorization.

Permission harus diverifikasi berdasarkan membership dan organization scope.

## G2. Permission catalog

Buat permissions dengan format konsisten:

module.resource.action

Contoh:

organization.company.view
organization.company.create
organization.company.update
organization.user.manage
organization.role.manage

cash.bank_account.view
cash.bank_account.create
cash.bank_account.update
cash.transaction.view
cash.transaction.create
cash.transaction.update
cash.transaction.submit
cash.transaction.approve
cash.position.view
cash.position.export
cash.cash_flow.view

audit.log.view

Gunakan action:

- view
- create
- update
- delete
- submit
- approve
- reject
- export
- administer

Buat tabel:

- roles
- permissions
- role_permissions
- user_role_assignments

Sesuaikan dengan tenant-aware role assignment.

## G3. Default role permissions

Buat seed role dan permission yang masuk akal.

Contoh:

SUPER_ADMIN:
- Administrasi platform sesuai batas tenant dan kebijakan platform.

GROUP_ADMIN:
- Administrasi organisasi dan pengguna dalam tenant/group yang diizinkan.

GROUP_CFO:
- Akses laporan dan cash position seluruh perusahaan dalam scope group.

COMPANY_CFO:
- Akses keuangan company yang ditugaskan.

TREASURY_MANAGER:
- Pengelolaan bank account dan cash transaction sesuai kewenangan.

FINANCIAL_CONTROLLER:
- View dan kontrol transaksi serta pelaporan sesuai scope.

ACCOUNTANT:
- Input dan update data transaksi sesuai kewenangan.

AUDITOR:
- Read-only terhadap data dan audit trail yang diizinkan.

EXECUTIVE_VIEWER:
- Dashboard dan laporan read-only.

Permission default harus terdokumentasi dan dapat dikonfigurasi.

Jangan memberikan hak approve kepada semua pengguna.

---

# H. ROW LEVEL SECURITY

RLS merupakan komponen wajib.

Aktifkan RLS pada semua tabel yang berisi data tenant, organisasi, user, transaksi, atau informasi sensitif.

Termasuk:

- Organization tables.
- Membership tables.
- Role assignments.
- Bank accounts.
- Cash transactions.
- Cash position snapshots.
- Audit logs.
- Financial master data.

## H1. Helper functions

Buat helper functions yang aman, misalnya:

- current_user_tenant_ids()
- user_has_permission(permission_code)
- user_can_access_company(company_id)
- user_can_access_branch(branch_id)
- user_has_role(role_code)

Nama boleh disesuaikan.

Gunakan auth.uid() untuk identitas user.

Jika menggunakan SECURITY DEFINER:

1. Batasi search_path.
2. Batasi EXECUTE privileges.
3. Hindari recursive RLS.
4. Jangan mengekspos helper function untuk akses tidak sah.
5. Pastikan function tidak dapat dipakai untuk mengambil data lintas tenant.

Jangan membuat fungsi authorization yang hanya memeriksa role name tanpa scope.

## H2. RLS rules

Setiap user hanya boleh:

- Membaca tenant yang memiliki membership aktif.
- Membaca group yang diizinkan.
- Membaca company yang ditugaskan atau masuk dalam scope group.
- Membaca branch yang diizinkan.
- Membuat transaksi pada company yang diizinkan.
- Mengubah transaksi sesuai permission dan status transaksi.
- Melihat audit log sesuai kewenangan.

Perhatikan relasi parent-child. Akses ke child record tidak boleh membuka akses ke parent tenant lain.

Untuk UPDATE, pastikan USING dan WITH CHECK diterapkan dengan benar.

Untuk DELETE, batasi secara ketat.

Jangan membuat policy seperti USING (true) pada tabel bisnis.

## H3. Security test

Buat minimal dua tenant dan dua company dalam test environment.

Uji:

1. User tenant A tidak dapat membaca tenant B.
2. User company A tidak dapat membaca company B tanpa scope.
3. User read-only tidak dapat membuat transaksi.
4. User tanpa permission tidak dapat mengubah bank account.
5. User tidak dapat mengubah tenant_id pada record miliknya.
6. User tidak dapat mengakses audit log yang tidak diizinkan.
7. User yang dinonaktifkan kehilangan akses.
8. User yang memiliki scope group dapat membaca company sesuai kewenangan.

Test harus benar-benar menjalankan query dengan identitas user yang berbeda.

Jangan menganggap pengujian menggunakan service role sebagai bukti RLS bekerja karena service role dapat melewati RLS.

---

# I. AUDIT TRAIL

Buat tabel audit_logs.

Kolom minimal:

- id.
- tenant_id.
- company_id nullable.
- actor_user_id nullable.
- action.
- module.
- entity_type.
- entity_id.
- old_values JSONB nullable.
- new_values JSONB nullable.
- metadata JSONB nullable.
- correlation_id.
- created_at.

Buat audit service terpusat.

Catat perubahan:

- Organization.
- User membership.
- Role assignment.
- Permission changes.
- Bank account.
- Cash transaction.
- Cash position snapshot.
- Approval actions.
- Critical system configuration.

Aturan:

1. Audit record harus append-only.
2. User biasa tidak boleh mengedit audit.
3. User biasa tidak boleh menghapus audit.
4. Jangan menyimpan password, token, secret, atau data autentikasi sensitif dalam audit.
5. Batasi ukuran old_values dan new_values.
6. Audit harus memiliki tenant context yang benar.
7. Jika operasi bisnis dan audit harus atomik, gunakan transaksi database atau mekanisme database yang menjamin keduanya konsisten.

Sediakan audit viewer dengan filter:

- Date.
- User.
- Module.
- Action.
- Company.
- Entity.

---

# J. MASTER DATA MANAGEMENT

Implementasikan master data berikut.

## J1. Currency

Tabel currencies:

- code.
- name.
- symbol.
- decimal_places.
- is_active.

Seed minimal:

- IDR.
- USD.
- EUR.
- SGD.
- JPY.
- CNY.
- AUD.
- GBP.

Validasi kode mata uang.

IDR menjadi base currency default tenant, tetapi base currency dapat dikonfigurasi.

## J2. Exchange rates

Buat tabel exchange_rates:

- tenant_id.
- base_currency.
- quote_currency.
- rate.
- effective_date.
- source.
- created_at.
- created_by.

Buat unique constraint sesuai kombinasi currency dan effective date.

Sediakan manual exchange rate input untuk Tahap 1.

Jangan membuat nilai kurs fiktif seolah-olah kurs aktual.

Untuk data awal, gunakan reference data mata uang saja. Kurs harus diinput secara manual atau berasal dari sumber yang terverifikasi.

## J3. Financial master data

Buat:

- transaction_categories.
- cash_flow_categories.
- account_categories.
- payment_methods.
- bank_master.
- counterparty_master.
- departments.
- cost_centers.
- profit_centers.

Siapkan struktur untuk integrasi chart of accounts di Tahap 2.

## J4. Fiscal periods

Dukung:

- Fiscal year.
- Fiscal period.
- Start date.
- End date.
- Status: OPEN, CLOSED, LOCKED.

Validasi transaksi agar tidak dapat dicatat pada periode yang terkunci kecuali ada permission khusus.

Untuk Tahap 1, implementasikan period validation dasar.

---

# K. BANK ACCOUNT MANAGEMENT

Buat modul pengelolaan rekening bank.

## K1. Tabel bank_accounts

Kolom minimal:

- id.
- tenant_id.
- company_id.
- branch_id nullable.
- bank_master_id.
- account_name.
- account_number_encrypted atau mekanisme perlindungan yang sesuai.
- account_number_masked.
- currency_code.
- account_type.
- opening_balance.
- opening_balance_date.
- minimum_operating_balance.
- restricted_balance.
- status.
- created_at.
- updated_at.
- created_by.

Jangan mengekspos nomor rekening lengkap kepada semua role.

Jika enkripsi diterapkan, gunakan key management di server dan dokumentasikan prosedur rotasi key.

Jangan menganggap masking sebagai enkripsi.

## K2. Bank account functionality

Implementasikan:

- Create account.
- Edit account.
- View account.
- Activate/deactivate.
- Filter company.
- Filter branch.
- Filter bank.
- Filter currency.
- Search.
- Account summary.

Rekening yang sudah memiliki transaksi tidak boleh dihapus secara sembarangan.

---

# L. CASH TRANSACTION MANAGEMENT

Buat cash transaction module.

## L1. Tabel cash_transactions

Kolom minimal:

- id.
- tenant_id.
- company_id.
- branch_id nullable.
- bank_account_id.
- transaction_number.
- transaction_date.
- value_date nullable.
- direction: INFLOW / OUTFLOW.
- category_id.
- description.
- amount NUMERIC.
- currency_code.
- exchange_rate nullable.
- base_currency_amount NUMERIC nullable.
- counterparty_id nullable.
- reference_number nullable.
- status.
- source_type.
- created_by.
- submitted_by nullable.
- approved_by nullable.
- approved_at nullable.
- created_at.
- updated_at.

Gunakan check constraints untuk amount > 0 dan nilai enum yang valid.

Jangan menyimpan inflow sebagai angka positif dan outflow sebagai angka negatif secara acak.

Simpan direction terpisah dan tentukan sign convention di calculation engine.

## L2. Transaction workflow

Tahap 1 harus mendukung status:

- DRAFT.
- SUBMITTED.
- APPROVED.
- REJECTED.
- CANCELLED.

Aturan:

- Creator dapat membuat draft.
- User dengan permission dapat submit.
- Approver yang berwenang dapat approve atau reject.
- User tidak boleh menyetujui transaksi sendiri jika aturan maker-checker diterapkan.
- Transaksi approved tidak boleh diedit bebas.
- Perubahan transaksi approved harus melalui mekanisme reversal atau adjustment yang tercatat.

Buat approval foundation sederhana.

Jangan membuat proses pembayaran bank sungguhan pada Tahap 1.

## L3. Transaction UI

Buat halaman:

- Cash Transactions.
- Create Transaction.
- Transaction Detail.
- Transaction Approval.
- Transaction History.

Form harus memvalidasi:

- Company.
- Bank account.
- Date.
- Direction.
- Category.
- Amount.
- Currency.
- Description.
- Fiscal period.

Sediakan filter:

- Date range.
- Company.
- Branch.
- Bank.
- Currency.
- Direction.
- Status.
- Category.

Sediakan pagination dan sorting.

---

# M. CASH POSITION ENGINE

Bangun cash position calculation engine.

Semua perhitungan harus berada pada server-side service atau database function yang teruji.

## M1. Definisi formula

Total Cash:

Total Cash = Cash on Hand + Bank Balance

Untuk implementasi Tahap 1 yang memiliki data rekening bank:

Bank Balance = Opening Balance + Approved Inflows - Approved Outflows

Available Cash:

Available Cash = Total Cash - Restricted Cash - Blocked Cash

Untuk Tahap 1, restricted balance berasal dari atribut rekening bank atau sumber data eksplisit lainnya.

Excess Cash:

Excess Cash = Available Cash - Minimum Operating Cash

Cash Position Gap:

Cash Position Gap = Available Cash - Required Liquidity

Jika Required Liquidity belum diinput, tampilkan Not Configured. Jangan menggunakan angka asumsi tersembunyi.

## M2. Perhitungan bank balance

Perhitungan harus:

1. Mengambil opening balance.
2. Memilih transaksi approved.
3. Menghitung transaksi sampai tanggal cut-off.
4. Memisahkan inflow dan outflow.
5. Memastikan currency sama.
6. Menghindari double counting.
7. Memperhitungkan tanggal transaksi dan value date sesuai kebijakan yang didokumentasikan.

Formula:

Bank Balance(cutoff) =
Opening Balance
+ SUM(Approved Inflows up to cutoff)
- SUM(Approved Outflows up to cutoff)

Jangan memasukkan transaksi draft, submitted, rejected, atau cancelled ke dalam saldo aktual.

## M3. Multi-currency

Hitung saldo setiap rekening dalam mata uang asal terlebih dahulu.

Untuk consolidated display:

Converted Balance = Source Currency Balance × Applicable Exchange Rate

Simpan atau tampilkan:

- Source currency.
- Source amount.
- Base currency.
- Exchange rate.
- Rate date.
- Conversion method.

Jangan menjumlahkan saldo IDR, USD, dan SGD tanpa konversi.

Jika kurs belum tersedia, tampilkan saldo mata uang asal dan status conversion unavailable.

Jangan mengarang kurs.

## M4. Cash position snapshot

Buat tabel cash_position_snapshots:

- id.
- tenant_id.
- company_id.
- snapshot_date.
- currency_code.
- total_cash.
- restricted_cash.
- blocked_cash.
- available_cash.
- minimum_operating_cash.
- excess_cash.
- calculation_version.
- calculated_at.
- calculated_by.

Snapshot harus menyimpan metadata perhitungan.

Jangan menganggap snapshot sebagai pengganti transaksi sumber.

Sediakan proses calculate dan refresh snapshot yang idempotent.

---

# N. BASIC CASH FLOW ENGINE

Bangun cash flow aktual sederhana berbasis transaksi.

## N1. Cash flow categories

Buat klasifikasi:

Operating Activities:
- Customer Receipts.
- Supplier Payments.
- Payroll.
- Operating Expenses.
- Tax Payments.
- Other Operating Cash Flow.

Investing Activities:
- CAPEX.
- Asset Sale.
- Investment Purchase.
- Investment Redemption.

Financing Activities:
- Loan Proceeds.
- Principal Repayment.
- Interest Payment.
- Equity Injection.
- Dividend Payment.

Category harus memiliki:

- category_code.
- category_name.
- cash_flow_section.
- direction_rule.
- is_active.

## N2. Formula

Net Operating Cash Flow =
Operating Inflows - Operating Outflows

Net Investing Cash Flow =
Investing Inflows - Investing Outflows

Net Financing Cash Flow =
Financing Inflows - Financing Outflows

Net Cash Flow =
Net Operating Cash Flow
+ Net Investing Cash Flow
+ Net Financing Cash Flow

Ending Cash =
Beginning Cash + Net Cash Flow

## N3. Cash flow report

Buat laporan:

- Daily Cash Flow.
- Weekly Cash Flow.
- Monthly Cash Flow.
- Operating Cash Flow.
- Investing Cash Flow.
- Financing Cash Flow.
- Net Cash Flow.
- Beginning Cash.
- Ending Cash.

Laporan harus menggunakan tanggal dan company scope yang benar.

Buat drill-down dari setiap kategori ke transaksi pembentuknya.

Tampilkan sumber data dan status transaksi.

## N4. Direct method

Tahap 1 mengimplementasikan actual cash flow dengan direct method berdasarkan transaksi kas yang disetujui.

Sediakan struktur untuk indirect method di Tahap 2, tetapi jangan membuat laporan indirect method palsu tanpa data laba rugi, non-cash adjustments, dan perubahan working capital.

---

# O. CENTRAL FINANCIAL CALCULATION ENGINE

Buat folder khusus, misalnya:

src/lib/financial-engine/

Minimal:

- cash-position.ts
- cash-flow.ts
- currency-conversion.ts
- calculation-types.ts
- formula-registry.ts
- rounding.ts
- calculation-errors.ts

Setiap fungsi harus:

- Pure function jika memungkinkan.
- Memiliki input schema.
- Memiliki output type.
- Memiliki unit test.
- Menggunakan decimal arithmetic yang aman.
- Mendokumentasikan currency dan precision.

Gunakan library decimal arithmetic yang sesuai jika diperlukan.

Jangan menggunakan JavaScript floating-point untuk kalkulasi nominal uang yang harus presisi.

Buat calculation metadata:

- formula_code.
- formula_version.
- calculation_date.
- source_record_ids.
- currency.
- precision.
- result.

Buat invariant:

Opening Cash + Net Cash Flow = Ending Cash

Total Inflow - Total Outflow = Net Cash Flow

Bank Balance = Opening Balance + Approved Inflow - Approved Outflow

Semua invariant harus diuji.

---

# P. ENTERPRISE UI/UX

Bangun UI yang profesional, modern, dan benar-benar terhubung dengan backend.

## P1. Design direction

Gunakan gaya:

- Premium enterprise.
- Minimalis.
- Profesional.
- Data-centric.
- Bersih.
- Konsisten.
- Mudah digunakan oleh finance professionals.

Gunakan:

- Sidebar.
- Topbar.
- Breadcrumb.
- Organization selector.
- Company selector.
- Date selector.
- Currency selector.
- Notification area.
- User menu.
- Search.

Sediakan light mode dan dark mode jika implementasi stabil.

## P2. Navigation structure

Buat menu:

DASHBOARD
- Executive Overview
- Cash Position
- Cash Flow

ORGANIZATION
- Corporate Groups
- Companies
- Business Units
- Branches
- Departments
- Cost Centers
- Users & Memberships

MASTER DATA
- Currency
- Exchange Rates
- Banks
- Bank Accounts
- Transaction Categories
- Cash Flow Categories
- Fiscal Periods

CASH MANAGEMENT
- Cash Transactions
- Transaction Approval
- Bank Accounts
- Cash Position
- Cash Flow Reports

ADMINISTRATION
- Roles & Permissions
- Audit Trail
- System Settings

Menu yang belum diimplementasikan secara fungsional harus diberi status Coming Later atau tidak ditampilkan sebagai fitur aktif.

Jangan membuat link kosong.

## P3. Halaman wajib

Implementasikan:

1. Login.
2. Forgot Password.
3. Dashboard.
4. Organization Overview.
5. Corporate Group Management.
6. Company Management.
7. Branch Management.
8. User Management.
9. Role Management.
10. Permission Management.
11. Currency Management.
12. Exchange Rate Management.
13. Bank Management.
14. Bank Account Management.
15. Cash Transactions.
16. Transaction Create/Edit.
17. Transaction Approval.
18. Cash Position.
19. Cash Flow.
20. Audit Trail.
21. Profile.
22. Access Denied.
23. Not Found.
24. System Configuration / Health.

Setiap halaman harus mempunyai loading, error, empty, dan success states sesuai konteks.

## P4. Dashboard

Executive Overview menampilkan data aktual dari database:

- Total Bank Balance.
- Total Available Cash.
- Restricted Cash.
- Excess Cash.
- Total Inflow.
- Total Outflow.
- Net Cash Flow.
- Ending Cash.
- Cash by Company.
- Cash by Currency.
- Recent Transactions.
- Pending Approvals.

Semua angka harus:

- Mengikuti tenant dan company scope.
- Mengikuti periode.
- Mengikuti currency.
- Memiliki tooltip definisi.
- Dapat ditelusuri ke sumber.

Jika data belum tersedia, tampilkan empty state.

Jangan mengisi angka dashboard dengan angka statis.

## P5. Reusable components

Buat:

- AppSidebar.
- AppHeader.
- Breadcrumb.
- DataTable.
- SearchInput.
- DateRangeFilter.
- CompanySelector.
- CurrencySelector.
- MetricCard.
- StatusBadge.
- ConfirmDialog.
- FormField.
- EmptyState.
- LoadingSkeleton.
- ErrorState.
- Pagination.
- PermissionGuard.

PermissionGuard hanya untuk UI convenience. Backend dan RLS tetap menjadi kontrol keamanan sebenarnya.

---

# Q. API DAN SERVICE LAYER

Pisahkan business logic dan UI.

Buat service yang konsisten:

- organization.service
- membership.service
- role.service
- permission.service
- currency.service
- exchange-rate.service
- bank.service
- bank-account.service
- cash-transaction.service
- cash-position.service
- cash-flow.service
- audit.service

Gunakan server-side validation.

Setiap API harus:

1. Memeriksa session.
2. Memeriksa membership.
3. Memeriksa tenant.
4. Memeriksa company scope.
5. Memeriksa permission.
6. Memvalidasi payload.
7. Menjalankan business logic.
8. Menulis audit bila relevan.
9. Mengembalikan response konsisten.

Buat error code yang jelas.

Contoh:

UNAUTHENTICATED
FORBIDDEN
TENANT_ACCESS_DENIED
COMPANY_ACCESS_DENIED
VALIDATION_ERROR
DUPLICATE_RECORD
PERIOD_LOCKED
TRANSACTION_INVALID_STATE
CURRENCY_RATE_MISSING
DATABASE_ERROR

Jangan mengirim detail database sensitif kepada browser.

---

# R. TESTING DAN QUALITY ASSURANCE

Testing wajib dijalankan sebelum acceptance.

## R1. Unit tests

Uji:

- Bank balance.
- Cash position.
- Available cash.
- Excess cash.
- Cash position gap.
- Cash inflow.
- Cash outflow.
- Net cash flow.
- Beginning cash.
- Ending cash.
- Currency conversion.
- Decimal rounding.
- Transaction status eligibility.

Sertakan:

- Nilai nol.
- Nilai negatif yang tidak valid.
- Nominal besar.
- Pecahan.
- Data kosong.
- Mata uang berbeda.
- Kurs tidak tersedia.
- Periode berbeda.
- Transaksi belum approved.

## R2. Database tests

Uji:

- Migration dari database kosong.
- Foreign key.
- Unique constraints.
- Check constraints.
- Cascading behavior.
- Transaction integrity.
- RLS policies.
- Indexes yang diperlukan.

## R3. Authentication tests

Uji:

- Login berhasil.
- Login gagal.
- Logout.
- Session expiration.
- User tanpa membership.
- User disabled.
- Membership revoked.

## R4. RBAC tests

Uji seluruh role utama.

Pastikan:

- Read-only tidak dapat menulis.
- Accountant tidak otomatis dapat approve.
- User tidak dapat mengubah permission sendiri.
- Group scope tidak bocor ke tenant lain.
- Company scope tidak bocor ke company lain.

## R5. RLS isolation tests

Buat test fixtures:

Tenant A:
- Company A1.
- Company A2.
- User A1.
- User A2.

Tenant B:
- Company B1.
- User B1.

Buktikan isolasi data melalui koneksi dengan JWT user masing-masing.

Jangan hanya menguji melalui service role.

## R6. E2E tests

Alur minimum:

1. Login.
2. Pilih organisasi.
3. Buat company.
4. Buat branch.
5. Buat user atau membership.
6. Assign role.
7. Buat bank account.
8. Buat cash transaction.
9. Submit transaction.
10. Approve transaction oleh user berbeda.
11. Hitung cash position.
12. Lihat cash flow.
13. Periksa audit trail.
14. Uji akses user tanpa izin.

## R7. Quality gate

Jalankan:

- npm install atau package manager sesuai repository.
- TypeScript check.
- Lint.
- Unit tests.
- Integration tests.
- E2E tests yang tersedia.
- Production build.

Jangan menyembunyikan kegagalan.

Jika test belum dapat dijalankan karena Supabase credentials atau environment tidak tersedia, tandai BLOCKED dan jelaskan langkah yang dibutuhkan.

---

# S. DEMO DATA DAN SEEDING

Buat seed data development yang realistis tetapi tidak menyesatkan.

Gunakan:

- Satu demo tenant.
- Satu corporate group.
- Dua demo company.
- Dua branch.
- Beberapa user dengan role berbeda.
- Beberapa bank accounts.
- Beberapa transaksi masuk dan keluar.
- Beberapa kategori cash flow.

Gunakan label DEMO.

Jangan menggunakan data perusahaan nyata atau informasi rekening nyata.

Seed harus terpisah dari migration schema dan tidak boleh otomatis dijalankan di production.

Sediakan prosedur reset development database.

Pastikan seed dapat dijalankan berulang tanpa duplikasi.

---

# T. DOKUMENTASI WAJIB

Buat dokumentasi:

docs/architecture/phase-1-architecture.md
docs/database/phase-1-schema.md
docs/database/migration-guide.md
docs/security/rbac-matrix.md
docs/security/rls-policies.md
docs/security/security-checklist.md
docs/formulas/cash-position.md
docs/formulas/cash-flow.md
docs/testing/phase-1-test-report.md
docs/deployment/local-setup.md
docs/deployment/vercel-supabase-setup.md
docs/phase-1-handover.md

README harus menjelaskan:

- Project overview.
- Requirements.
- Installation.
- Environment variables.
- Supabase setup.
- Migration commands.
- Seed commands.
- Development commands.
- Testing commands.
- Production build.

---

# U. ACCEPTANCE CRITERIA TAHAP 1

Tahap 1 hanya dinyatakan lulus apabila seluruh kriteria berikut telah diverifikasi.

## U1. Project foundation

- [ ] Project berjalan secara lokal.
- [ ] TypeScript strict aktif.
- [ ] Environment validation aktif.
- [ ] Supabase client berfungsi.
- [ ] Production build berhasil.
- [ ] Tidak ada secret pada frontend.

## U2. Database

- [ ] Seluruh migration tersedia.
- [ ] Database kosong dapat dimigrasikan.
- [ ] Foreign keys berfungsi.
- [ ] Unique constraints berfungsi.
- [ ] Check constraints berfungsi.
- [ ] Indexes dibuat.
- [ ] NUMERIC digunakan untuk nilai uang.
- [ ] Seed development dapat dijalankan.

## U3. Organization

- [ ] Tenant dapat dibuat.
- [ ] Corporate group dapat dibuat.
- [ ] Company dapat dibuat.
- [ ] Branch dapat dibuat.
- [ ] Department dapat dibuat.
- [ ] Cost center dapat dibuat.
- [ ] Fiscal periods dapat dibuat.
- [ ] Organization selector berfungsi.

## U4. Authentication

- [ ] Login berhasil.
- [ ] Logout berhasil.
- [ ] Session handling berjalan.
- [ ] Password reset tersedia.
- [ ] User profile terhubung dengan Supabase Auth.
- [ ] Membership berfungsi.
- [ ] User tanpa membership tidak memperoleh akses.

## U5. RBAC

- [ ] Role tersedia.
- [ ] Permission tersedia.
- [ ] Role-permission mapping berfungsi.
- [ ] User-role assignment berfungsi.
- [ ] Company scope diperiksa.
- [ ] Branch scope diperiksa.
- [ ] Read-only user tidak dapat melakukan write.

## U6. RLS

- [ ] RLS aktif pada seluruh tabel sensitif.
- [ ] Tenant isolation lulus.
- [ ] Company isolation lulus.
- [ ] Branch isolation lulus.
- [ ] Unauthorized write ditolak.
- [ ] User tidak dapat mengubah tenant ownership.
- [ ] Service role key tidak digunakan sebagai bukti RLS test.

## U7. Audit

- [ ] Audit log dibuat.
- [ ] Perubahan penting tercatat.
- [ ] Audit log tidak dapat diubah user biasa.
- [ ] Audit viewer berfungsi.
- [ ] Informasi sensitif tidak masuk audit.

## U8. Master data

- [ ] Currency master berfungsi.
- [ ] Exchange rate input berfungsi.
- [ ] Bank master berfungsi.
- [ ] Bank account management berfungsi.
- [ ] Cash flow categories berfungsi.
- [ ] Fiscal period validation berfungsi.

## U9. Cash management

- [ ] Bank account dapat dibuat.
- [ ] Cash transaction dapat dibuat.
- [ ] Cash transaction dapat disimpan ke Supabase.
- [ ] Workflow draft-submit-approve-reject berfungsi.
- [ ] Maker-checker berfungsi.
- [ ] Transaksi tidak approved tidak masuk saldo aktual.
- [ ] Bank balance dihitung dengan benar.
- [ ] Available cash dihitung dengan benar.
- [ ] Excess cash dihitung dengan benar.
- [ ] Multi-currency tidak dijumlahkan secara salah.
- [ ] Cash position snapshot berfungsi.
- [ ] Cash flow direct method berfungsi.
- [ ] Drill-down ke transaksi berfungsi.

## U10. UI

- [ ] Login UI berfungsi.
- [ ] Sidebar berfungsi.
- [ ] Navigation berfungsi.
- [ ] Organization selector berfungsi.
- [ ] Dashboard memakai data database.
- [ ] Cash position page berfungsi.
- [ ] Cash flow page berfungsi.
- [ ] Bank account page berfungsi.
- [ ] Transaction page berfungsi.
- [ ] Audit viewer berfungsi.
- [ ] Loading state tersedia.
- [ ] Empty state tersedia.
- [ ] Error state tersedia.
- [ ] Responsive layout berfungsi.

## U11. Testing

- [ ] Unit tests lulus.
- [ ] Integration tests lulus.
- [ ] RLS tests lulus.
- [ ] Authentication tests lulus.
- [ ] E2E core workflow lulus.
- [ ] TypeScript check lulus.
- [ ] Lint lulus.
- [ ] Production build lulus.

## U12. Documentation

- [ ] Architecture documentation tersedia.
- [ ] Schema documentation tersedia.
- [ ] Migration guide tersedia.
- [ ] RBAC matrix tersedia.
- [ ] RLS documentation tersedia.
- [ ] Formula documentation tersedia.
- [ ] Test report tersedia.
- [ ] Deployment guide tersedia.
- [ ] Handover document tersedia.

---

# V. IMPLEMENTATION EXECUTION ORDER

Ikuti urutan berikut:

1. Repository inspection.
2. Architecture and implementation plan.
3. Project foundation.
4. Supabase integration.
5. Core migrations.
6. Tenant and organization.
7. Authentication and profiles.
8. Membership and RBAC.
9. RLS and security tests.
10. Audit trail.
11. Master data.
12. Bank account management.
13. Cash transaction management.
14. Approval workflow.
15. Cash position engine.
16. Basic cash flow engine.
17. API and service layer.
18. Enterprise UI.
19. Dashboard and reporting.
20. Unit tests.
21. Integration tests.
22. E2E tests.
23. Production build.
24. Documentation.
25. Acceptance gate.

Jangan melewati urutan keamanan dan database demi mempercepat pembuatan UI.

---

# W. FINAL EXECUTION REPORT

Setelah implementasi selesai, berikan laporan berikut.

## 1. Implementation Summary

Jelaskan apa yang benar-benar telah dibuat.

## 2. Files Created

Daftar file baru.

## 3. Files Modified

Daftar file yang diubah.

## 4. Database Migrations

Daftar migration dan tabel yang dihasilkan.

## 5. Security

Jelaskan:
- Tenant isolation.
- RBAC.
- RLS.
- Audit.
- Secret management.

## 6. Functional Features

Jelaskan fitur yang telah diuji dan berfungsi.

## 7. Test Results

Tampilkan hasil aktual:
- TypeScript.
- Lint.
- Unit tests.
- Integration tests.
- RLS tests.
- E2E tests.
- Build.

Jangan mengarang hasil test.

## 8. Acceptance Checklist

Gunakan status:
- PASS.
- FAIL.
- BLOCKED.
- NOT IMPLEMENTED.

Sertakan bukti untuk setiap status.

## 9. Outstanding Issues

Daftar bug, keterbatasan, dan risiko.

## 10. Phase 2 Handover

Buat handover yang berisi:

- Struktur project terakhir.
- Database migration terakhir.
- Tabel yang tersedia.
- API yang tersedia.
- Services yang tersedia.
- Formula yang tersedia.
- RLS helper functions.
- RBAC permission codes.
- UI routes.
- Test status.
- Environment variables.
- Known issues.
- Extension points untuk Tahap 2.

Jangan mengulang pekerjaan Tahap 1 pada Tahap 2.

---

# INSTRUKSI EKSEKUSI TERAKHIR

MULAI SEKARANG.

Pertama, periksa repository dan lingkungan kerja.

Kedua, buat implementation plan.

Ketiga, implementasikan seluruh pekerjaan Tahap 1 secara nyata.

Keempat, jalankan testing dan perbaiki error.

Kelima, tampilkan final execution report dan acceptance gate.

Jangan berhenti pada mockup, dokumentasi, atau contoh kode.

Jangan menyatakan Tahap 1 selesai jika acceptance criteria belum terpenuhi.

Jika ada pekerjaan yang tidak dapat dilakukan karena keterbatasan akses, nyatakan dengan jujur dan berikan instruksi spesifik agar dapat diselesaikan.

TARGET AKHIR:

CTMS Enterprise memiliki fondasi aplikasi nyata dengan Supabase, multi-tenant, corporate group, authentication, RBAC, RLS, audit trail, master data, bank account management, cash transaction, cash position, cash flow aktual, dashboard, dan automated testing yang dapat menjadi fondasi aman untuk Tahap 2.