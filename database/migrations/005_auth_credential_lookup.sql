-- Restrict account authentication and password changes to narrow backend routines.
-- Run as SET ROLE techverse_owner after 004_seed_event_catalog.sql.
BEGIN;

-- Remove column privileges granted by an earlier version of 002_app_grants.sql.
REVOKE SELECT, UPDATE ON public.users FROM techverse_app;
REVOKE SELECT (user_id, role_id, login_id, password_hash, display_name,
               is_active, must_change_password, password_changed_at),
       UPDATE (password_hash)
ON public.users FROM techverse_app;

CREATE OR REPLACE FUNCTION public.lookup_app_login_credential(p_login_id TEXT)
RETURNS TABLE (
    user_id UUID,
    role_key TEXT,
    password_hash TEXT,
    must_change_password BOOLEAN
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT u.user_id, r.role_key, u.password_hash, u.must_change_password
      FROM public.users AS u
      JOIN public.roles AS r ON r.role_id = u.role_id
     WHERE u.is_active
       AND NULLIF(pg_catalog.btrim(p_login_id), '') IS NOT NULL
       AND pg_catalog.lower(pg_catalog.btrim(u.login_id))
           = pg_catalog.lower(pg_catalog.btrim(p_login_id))
$$;

ALTER FUNCTION public.lookup_app_login_credential(TEXT) OWNER TO techverse_owner;
REVOKE ALL ON FUNCTION public.lookup_app_login_credential(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.lookup_app_login_credential(TEXT) TO techverse_app;

-- Preserve the existing self-service password-change workflow without granting
-- direct UPDATE access to users.password_hash. The existing trigger updates
-- password-change timestamps/flags and revokes the user's active sessions.
CREATE OR REPLACE FUNCTION public.change_current_user_password(p_password_hash TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_user_id UUID;
    v_role_key TEXT;
BEGIN
    v_user_id := public.current_app_user_id();
    v_role_key := public.current_app_role();

    IF v_user_id IS NULL
       OR v_role_key NOT IN ('judge', 'admin', 'super_admin')
       OR p_password_hash IS NULL
       OR p_password_hash NOT LIKE '$argon2id$%'
       OR NOT EXISTS (
           SELECT 1
             FROM public.users AS u
             JOIN public.roles AS r ON r.role_id = u.role_id
            WHERE u.user_id = v_user_id
              AND u.is_active
              AND r.role_key = v_role_key
       ) THEN
        RAISE EXCEPTION 'an active authenticated account and Argon2id password hash are required';
    END IF;

    UPDATE public.users AS u
       SET password_hash = p_password_hash
     WHERE u.user_id = v_user_id;
END;
$$;

ALTER FUNCTION public.change_current_user_password(TEXT) OWNER TO techverse_owner;
REVOKE ALL ON FUNCTION public.change_current_user_password(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.change_current_user_password(TEXT) TO techverse_app;

COMMIT;
