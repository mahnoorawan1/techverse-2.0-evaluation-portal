-- Run after 001_initial_schema.sql, as a database administrator or schema owner.
-- Attach a separately provisioned LOGIN role to techverse_app through the provider
-- or secret-managed role process; do not store a password in this file.
BEGIN;

REVOKE ALL PRIVILEGES ON ALL TABLES IN SCHEMA public FROM techverse_app;
REVOKE CREATE ON SCHEMA public FROM techverse_app;
-- Remove any old table-level or column-level account-read/password grants.
-- Login lookup and password changes are exposed through restricted routines
-- added after the base schema; the app role gets no direct users-table access.
REVOKE SELECT, UPDATE ON public.users FROM techverse_app;
REVOKE SELECT (user_id, role_id, login_id, password_hash, display_name,
               is_active, must_change_password, password_changed_at),
       UPDATE (password_hash)
ON public.users FROM techverse_app;

GRANT SELECT ON public.roles,
                public.categories,
                public.projects,
                public.project_members,
                public.rubrics,
                public.rubric_criteria,
                public.rubric_levels,
                public.judge_project_scope
TO techverse_app;

-- Login credential reads and password changes use restricted routines in
-- 005_auth_credential_lookup.sql; the app has no direct users-table privileges.
-- Session resolution uses a restricted routine; the app can read its resolved
-- session and update only activity/revocation timestamps.
GRANT SELECT ON public.user_sessions TO techverse_app;
GRANT UPDATE (last_seen_at, revoked_at) ON public.user_sessions TO techverse_app;

GRANT SELECT, INSERT, UPDATE ON public.judge_category_assignments,
                                  public.evaluations,
                                  public.evaluation_scores
TO techverse_app;

-- Generic audit events can only be inserted by their stated current actor through RLS.
-- Protected reopen/correction events are inserted by owner-controlled triggers.
GRANT SELECT, INSERT ON public.audit_log_entries TO techverse_app;
REVOKE UPDATE, DELETE, TRUNCATE ON public.audit_log_entries FROM techverse_app;
REVOKE DELETE, TRUNCATE ON public.judge_category_assignments,
                             public.evaluations,
                             public.evaluation_scores,
                             public.projects,
                             public.project_members
FROM techverse_app;

COMMIT;
