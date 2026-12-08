-- Supabase PostgreSQL Migration 0014: Non-Recursive RLS Helper Functions (Hardened SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.current_user_tenant_ids()
RETURNS SETOF UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT m.tenant_id
  FROM public.memberships m
  JOIN public.profiles p ON p.id = m.user_id
  WHERE m.user_id = auth.uid() AND p.is_active = TRUE
  UNION
  SELECT DISTINCT tm.tenant_id
  FROM public.tenant_memberships tm
  JOIN public.profiles p ON p.id = tm.user_id
  WHERE tm.user_id = auth.uid() AND tm.status = 'ACTIVE' AND p.is_active = TRUE;
$$;

CREATE OR REPLACE FUNCTION public.user_has_role(target_role_code TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_active = TRUE AND p.is_super_admin = TRUE
  )
  OR EXISTS (
    SELECT 1 FROM public.memberships m
    JOIN public.profiles p ON p.id = m.user_id
    WHERE m.user_id = auth.uid() AND p.is_active = TRUE AND m.role_code = target_role_code
  )
  OR EXISTS (
    SELECT 1 FROM public.user_role_assignments ura
    JOIN public.profiles p ON p.id = ura.user_id
    WHERE ura.user_id = auth.uid() AND p.is_active = TRUE AND ura.is_active = TRUE AND ura.role_code = target_role_code
  );
$$;

CREATE OR REPLACE FUNCTION public.user_has_permission(target_permission_code TEXT, target_tenant_id UUID DEFAULT NULL)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_active = TRUE AND p.is_super_admin = TRUE
  )
  OR EXISTS (
    SELECT 1
    FROM public.memberships m
    JOIN public.profiles p ON p.id = m.user_id
    JOIN public.role_permissions rp ON rp.role_code = m.role_code
    WHERE m.user_id = auth.uid()
      AND p.is_active = TRUE
      AND rp.permission_code = target_permission_code
      AND (target_tenant_id IS NULL OR m.tenant_id = target_tenant_id)
  )
  OR EXISTS (
    SELECT 1
    FROM public.user_role_assignments ura
    JOIN public.profiles p ON p.id = ura.user_id
    JOIN public.role_permissions rp ON rp.role_code = ura.role_code
    WHERE ura.user_id = auth.uid()
      AND p.is_active = TRUE
      AND ura.is_active = TRUE
      AND rp.permission_code = target_permission_code
      AND (target_tenant_id IS NULL OR ura.tenant_id = target_tenant_id)
  );
$$;

CREATE OR REPLACE FUNCTION public.user_can_access_company(target_company_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_active = TRUE AND p.is_super_admin = TRUE
  )
  OR EXISTS (
    SELECT 1
    FROM public.companies c
    JOIN public.memberships m ON m.tenant_id = c.tenant_id
    JOIN public.profiles p ON p.id = m.user_id
    WHERE c.id = target_company_id
      AND m.user_id = auth.uid()
      AND p.is_active = TRUE
      AND (m.scope = 'GROUP' OR m.company_id = target_company_id)
  )
  OR EXISTS (
    SELECT 1
    FROM public.user_company_assignments uca
    JOIN public.profiles p ON p.id = uca.user_id
    WHERE uca.user_id = auth.uid()
      AND p.is_active = TRUE
      AND uca.company_id = target_company_id
      AND uca.status = 'ACTIVE'
  );
$$;

CREATE OR REPLACE FUNCTION public.user_can_access_branch(target_branch_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid() AND p.is_active = TRUE AND p.is_super_admin = TRUE
  )
  OR EXISTS (
    SELECT 1
    FROM public.branches b
    JOIN public.memberships m ON m.tenant_id = b.tenant_id
    JOIN public.profiles p ON p.id = m.user_id
    WHERE b.id = target_branch_id
      AND m.user_id = auth.uid()
      AND p.is_active = TRUE
      AND (
        m.scope = 'GROUP'
        OR (m.scope = 'COMPANY' AND m.company_id = b.company_id)
        OR m.branch_id = target_branch_id
      )
  )
  OR EXISTS (
    SELECT 1
    FROM public.user_branch_assignments uba
    JOIN public.profiles p ON p.id = uba.user_id
    WHERE uba.user_id = auth.uid()
      AND p.is_active = TRUE
      AND uba.branch_id = target_branch_id
      AND uba.status = 'ACTIVE'
  );
$$;

REVOKE ALL ON FUNCTION public.current_user_tenant_ids() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_has_role(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_has_permission(TEXT, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_can_access_company(UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.user_can_access_branch(UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.current_user_tenant_ids() TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_has_role(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_has_permission(TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_can_access_company(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.user_can_access_branch(UUID) TO authenticated;
