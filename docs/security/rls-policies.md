# Kebijakan Row Level Security (RLS) Supabase PostgreSQL

Seluruh kebijakan RLS PostgreSQL didefinisikan pada:
- `supabase/migrations/0003_rls_and_indexes.sql`
- `supabase/migrations/0014_rls_helper_functions.sql`
- `supabase/migrations/0015_rls_policies_phase1.sql`

## 1. Helper Functions (`SECURITY DEFINER`, `SET search_path = public, auth`)
- `current_user_tenant_ids()`: Mengembalikan daftar `tenant_id` aktif milik `auth.uid()`.
- `user_has_role(target_tenant_id, allowed_roles[])`: Mengecek role aktif pada `memberships`.
- `user_has_permission(target_tenant_id, target_permission)`: Memeriksa izin granular `module.resource.action` melalui `role_permissions`.
- `user_can_access_company(target_tenant_id, target_company_id)`: Memvalidasi scope `GROUP` atau kesesuaian `company_id`.
- `user_can_access_branch(target_tenant_id, target_company_id, target_branch_id)`: Memvalidasi isolasi hingga tingkat cabang (`user_branch_assignments`).

## 2. Prinsip Kebijakan
- Setiap tabel multi-tenant mengaktifkan `ALTER TABLE ... ENABLE ROW LEVEL SECURITY`.
- Policy `INSERT` dan `UPDATE` menyertakan klausa `WITH CHECK` agar tidak ada data lintas-tenant atau lintas-perusahaan yang dapat disisipkan/dimutasi.
- `audit_logs` bersifat append-only (`INSERT` untuk aktor tenant terkait, `SELECT` untuk role governance/auditor, **dilarang `UPDATE`/`DELETE`** yang juga dikunci oleh trigger `prevent_audit_log_mutation()` pada migrasi `0013`).
- `currencies`, `bank_master`, `cash_flow_categories`, `payment_methods`, `roles`, dan `permissions` bersifat read-only bagi pengguna terautentikasi dan hanya boleh dimodifikasi oleh service role/admin sistem.

## 3. Catatan Pengujian Live Cloud
Verifikasi eksekusi RLS dengan JWT Supabase live berstatus `BLOCKED` pada lingkungan sandbox lokal karena kredensial proyek Supabase Cloud (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) belum dikonfigurasi di runtime ini.
