-- One-time first-account bootstrap for a database that has no super_admin yet.
-- Run after migrations 001-005, using a trusted operator who may SET ROLE
-- techverse_owner. This function cannot be used to reset or replace accounts.
BEGIN;

SET LOCAL ROLE techverse_owner;

-- Durable single-use marker. It is separate from users so deleting or
-- deactivating the initial account cannot reopen the bootstrap path.
CREATE TABLE IF NOT EXISTS public.first_super_admin_bootstrap_marker (
    marker_key TEXT PRIMARY KEY CHECK (marker_key = 'completed'),
    bootstrapped_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE public.first_super_admin_bootstrap_marker ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.first_super_admin_bootstrap_marker FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS first_super_admin_bootstrap_marker_owner_policy
    ON public.first_super_admin_bootstrap_marker;
DROP POLICY IF EXISTS first_super_admin_bootstrap_marker_owner_read_policy
    ON public.first_super_admin_bootstrap_marker;
DROP POLICY IF EXISTS first_super_admin_bootstrap_marker_owner_insert_policy
    ON public.first_super_admin_bootstrap_marker;
CREATE POLICY first_super_admin_bootstrap_marker_owner_read_policy
    ON public.first_super_admin_bootstrap_marker FOR SELECT TO techverse_owner
    USING (TRUE);
CREATE POLICY first_super_admin_bootstrap_marker_owner_insert_policy
    ON public.first_super_admin_bootstrap_marker FOR INSERT TO techverse_owner
    WITH CHECK (TRUE);
REVOKE ALL ON TABLE public.first_super_admin_bootstrap_marker FROM PUBLIC;
REVOKE ALL ON TABLE public.first_super_admin_bootstrap_marker FROM techverse_app;
REVOKE UPDATE, DELETE, TRUNCATE
    ON TABLE public.first_super_admin_bootstrap_marker FROM techverse_owner;

CREATE OR REPLACE FUNCTION public.bootstrap_first_super_admin(
    p_user_id UUID,
    p_login_id TEXT,
    p_password_hash TEXT,
    p_display_name TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_role_id SMALLINT;
    v_marker_key TEXT;
BEGIN
    PERFORM pg_catalog.pg_advisory_xact_lock(74112003);

    IF p_user_id IS NULL
       OR NULLIF(pg_catalog.btrim(p_login_id), '') IS NULL
       OR NULLIF(pg_catalog.btrim(p_display_name), '') IS NULL
       OR p_password_hash IS NULL
       OR p_password_hash NOT LIKE '$argon2id$%' THEN
        RAISE EXCEPTION 'valid account fields and an Argon2id password hash are required';
    END IF;

    IF EXISTS (
        SELECT 1
          FROM public.users AS u
          JOIN public.roles AS r ON r.role_id = u.role_id
         WHERE r.role_key = 'super_admin'
    ) THEN
        RAISE EXCEPTION 'a super_admin account already exists; bootstrap is permanently closed';
    END IF;

    -- The primary key arbitrates concurrent callers. A conflicting insert
    -- waits for the first transaction, then returns no row if it committed.
    -- Because the marker and account are in this transaction, rollback of the
    -- first bootstrap attempt leaves the operation retryable.
    INSERT INTO public.first_super_admin_bootstrap_marker (marker_key)
    VALUES ('completed')
    ON CONFLICT (marker_key) DO NOTHING
    RETURNING marker_key INTO v_marker_key;
    IF v_marker_key IS NULL THEN
        RAISE EXCEPTION 'the initial super_admin bootstrap has already completed';
    END IF;

    SELECT r.role_id INTO v_role_id
      FROM public.roles AS r
     WHERE r.role_key = 'super_admin';
    IF v_role_id IS NULL THEN
        RAISE EXCEPTION 'super_admin role is not installed';
    END IF;

    INSERT INTO public.users (user_id, role_id, login_id, password_hash, display_name)
    VALUES (p_user_id, v_role_id, pg_catalog.btrim(p_login_id), p_password_hash,
            pg_catalog.btrim(p_display_name));

    INSERT INTO public.audit_log_entries
        (actor_user_id, action_key, target_type, target_id, reason, after_data)
    VALUES
        (NULL, 'user.initial_super_admin_bootstrapped', 'user', p_user_id,
         'Initial super_admin provisioned through the controlled first-account bootstrap.',
         pg_catalog.jsonb_build_object('role_key', 'super_admin',
                                      'login_id', pg_catalog.btrim(p_login_id),
                                      'display_name', pg_catalog.btrim(p_display_name)));

    RETURN p_user_id;
END;
$$;

ALTER FUNCTION public.bootstrap_first_super_admin(UUID, TEXT, TEXT, TEXT)
    OWNER TO techverse_owner;
REVOKE ALL ON FUNCTION public.bootstrap_first_super_admin(UUID, TEXT, TEXT, TEXT)
    FROM PUBLIC;
REVOKE ALL ON FUNCTION public.bootstrap_first_super_admin(UUID, TEXT, TEXT, TEXT)
    FROM techverse_app;

COMMIT;
