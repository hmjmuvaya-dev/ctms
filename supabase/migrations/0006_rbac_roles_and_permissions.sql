-- Supabase PostgreSQL Migration 0006: RBAC Roles, Permissions Catalog, Role Permissions & User Role Assignments
CREATE TABLE IF NOT EXISTS public.roles (
  code VARCHAR(40) PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  default_scope VARCHAR(20) NOT NULL CHECK (default_scope IN ('GROUP', 'COMPANY', 'BRANCH', 'DEPARTMENT', 'OWN')),
  is_system BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.permissions (
  code VARCHAR(80) PRIMARY KEY,
  module VARCHAR(40) NOT NULL,
  resource VARCHAR(40) NOT NULL,
  action VARCHAR(24) NOT NULL CHECK (action IN ('view', 'create', 'update', 'delete', 'submit', 'approve', 'reject', 'export', 'reconcile', 'lock', 'unlock', 'administer')),
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role_code VARCHAR(40) NOT NULL REFERENCES public.roles(code) ON DELETE CASCADE,
  permission_code VARCHAR(80) NOT NULL REFERENCES public.permissions(code) ON DELETE CASCADE,
  PRIMARY KEY (role_code, permission_code)
);

CREATE TABLE IF NOT EXISTS public.user_role_assignments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_code VARCHAR(40) NOT NULL REFERENCES public.roles(code) ON DELETE CASCADE,
  scope VARCHAR(20) NOT NULL CHECK (scope IN ('TENANT', 'GROUP', 'COMPANY', 'BRANCH', 'DEPARTMENT', 'OWN')),
  company_id UUID REFERENCES public.companies(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE CASCADE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
