-- Super-admin reset controls. This migration defines guarded operations only;
-- it does not run a reset or delete event data.
BEGIN;

SET LOCAL ROLE techverse_owner;

-- Add only the owner policies needed by the SECURITY DEFINER reset routines.
-- The application role receives no direct DELETE privileges.
REVOKE DELETE, TRUNCATE ON public.projects, public.project_members,
    public.judge_category_assignments, public.evaluations, public.evaluation_scores
FROM techverse_app, PUBLIC;

DROP POLICY IF EXISTS projects_reset_owner_delete_policy ON public.projects;
CREATE POLICY projects_reset_owner_delete_policy
    ON public.projects FOR DELETE TO techverse_owner USING (TRUE);
DROP POLICY IF EXISTS project_members_reset_owner_delete_policy ON public.project_members;
CREATE POLICY project_members_reset_owner_delete_policy
    ON public.project_members FOR DELETE TO techverse_owner USING (TRUE);
DROP POLICY IF EXISTS assignments_reset_owner_delete_policy ON public.judge_category_assignments;
CREATE POLICY assignments_reset_owner_delete_policy
    ON public.judge_category_assignments FOR DELETE TO techverse_owner USING (TRUE);
DROP POLICY IF EXISTS evaluations_reset_owner_delete_policy ON public.evaluations;
CREATE POLICY evaluations_reset_owner_delete_policy
    ON public.evaluations FOR DELETE TO techverse_owner USING (TRUE);
DROP POLICY IF EXISTS scores_reset_owner_delete_policy ON public.evaluation_scores;
CREATE POLICY scores_reset_owner_delete_policy
    ON public.evaluation_scores FOR DELETE TO techverse_owner USING (TRUE);

-- Super admins must be able to review the complete retained audit history.
DROP POLICY IF EXISTS audit_log_admin_read_policy ON public.audit_log_entries;
CREATE POLICY audit_log_admin_read_policy ON public.audit_log_entries FOR SELECT
    USING (public.current_app_role() IN ('admin', 'super_admin'));

CREATE OR REPLACE FUNCTION public.preview_super_admin_reset(p_scope TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_actor UUID := public.current_app_user_id();
    v_delete JSONB;
    v_retain JSONB;
BEGIN
    IF p_scope IS NULL OR p_scope NOT IN ('test_evaluations', 'full_event_data')
       OR public.current_app_role() IS DISTINCT FROM 'super_admin'
       OR v_actor IS NULL
       OR NOT EXISTS (
           SELECT 1 FROM public.users AS u
           JOIN public.roles AS r ON r.role_id = u.role_id
           WHERE u.user_id = v_actor AND u.is_active AND r.role_key = 'super_admin'
       ) THEN
        RAISE EXCEPTION 'an active super admin and a valid reset scope are required';
    END IF;

    SELECT pg_catalog.jsonb_build_object(
        'evaluation_score_rows', (SELECT COUNT(*) FROM public.evaluation_scores),
        'evaluations', (SELECT COUNT(*) FROM public.evaluations),
        'judge_sets_to_reopen', (SELECT COUNT(*) FROM public.judge_evaluation_sets WHERE status = 'submitted'),
        'project_members', CASE WHEN p_scope = 'full_event_data' THEN (SELECT COUNT(*) FROM public.project_members) ELSE 0 END,
        'projects', CASE WHEN p_scope = 'full_event_data' THEN (SELECT COUNT(*) FROM public.projects) ELSE 0 END,
        'category_assignments', CASE WHEN p_scope = 'full_event_data' THEN (SELECT COUNT(*) FROM public.judge_category_assignments) ELSE 0 END
    ) INTO v_delete;

    SELECT pg_catalog.jsonb_build_object(
        'users', (SELECT COUNT(*) FROM public.users),
        'roles', (SELECT COUNT(*) FROM public.roles),
        'audit_log_entries', (SELECT COUNT(*) FROM public.audit_log_entries),
        'judge_evaluation_submission_history', (SELECT COUNT(*) FROM public.judge_evaluation_submission_history),
        'judge_evaluation_sets', (SELECT COUNT(*) FROM public.judge_evaluation_sets),
        'user_sessions', (SELECT COUNT(*) FROM public.user_sessions),
        'first_super_admin_bootstrap_marker', (SELECT COUNT(*) FROM public.first_super_admin_bootstrap_marker),
        'categories', (SELECT COUNT(*) FROM public.categories),
        'projects', CASE WHEN p_scope = 'test_evaluations' THEN (SELECT COUNT(*) FROM public.projects) ELSE 0 END,
        'project_members', CASE WHEN p_scope = 'test_evaluations' THEN (SELECT COUNT(*) FROM public.project_members) ELSE 0 END,
        'category_assignments', CASE WHEN p_scope = 'test_evaluations' THEN (SELECT COUNT(*) FROM public.judge_category_assignments) ELSE 0 END,
        'rubrics', (SELECT COUNT(*) FROM public.rubrics),
        'rubric_criteria', (SELECT COUNT(*) FROM public.rubric_criteria),
        'rubric_levels', (SELECT COUNT(*) FROM public.rubric_levels)
    ) INTO v_retain;

    RETURN pg_catalog.jsonb_build_object(
        'scope', p_scope,
        'deleteCounts', v_delete,
        'retainCounts', v_retain,
        'previewedAt', pg_catalog.clock_timestamp()
    );
END;
$$;
ALTER FUNCTION public.preview_super_admin_reset(TEXT) OWNER TO techverse_owner;

CREATE OR REPLACE FUNCTION public.execute_super_admin_reset(
    p_scope TEXT,
    p_reason TEXT,
    p_confirmation TEXT,
    p_expected_delete_counts JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_actor UUID := public.current_app_user_id();
    v_reason TEXT := NULLIF(pg_catalog.btrim(p_reason), '');
    v_preview JSONB;
    v_expected_phrase TEXT;
    v_deleted JSONB;
BEGIN
    IF p_scope IS NULL OR p_scope NOT IN ('test_evaluations', 'full_event_data')
       OR public.current_app_role() IS DISTINCT FROM 'super_admin'
       OR v_actor IS NULL
       OR v_reason IS NULL
       OR pg_catalog.length(v_reason) > 1000
       OR NOT EXISTS (
           SELECT 1 FROM public.users AS u
           JOIN public.roles AS r ON r.role_id = u.role_id
           WHERE u.user_id = v_actor AND u.is_active AND r.role_key = 'super_admin'
       ) THEN
        RAISE EXCEPTION 'an active super admin, valid reset scope, and reason are required';
    END IF;

    v_expected_phrase := CASE p_scope
        WHEN 'test_evaluations' THEN 'RESET TEST EVALUATIONS'
        ELSE 'RESET ALL EVENT DATA'
    END;
    IF p_confirmation IS DISTINCT FROM v_expected_phrase THEN
        RAISE EXCEPTION 'the reset confirmation phrase does not match';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('techverse.super_admin.reset', 0));
    LOCK TABLE public.judge_evaluation_sets, public.evaluations, public.evaluation_scores
        IN ACCESS EXCLUSIVE MODE;
    IF p_scope = 'full_event_data' THEN
        LOCK TABLE public.project_members, public.projects, public.judge_category_assignments
            IN ACCESS EXCLUSIVE MODE;
    END IF;
    v_preview := public.preview_super_admin_reset(p_scope);
    IF p_expected_delete_counts IS DISTINCT FROM (v_preview -> 'deleteCounts') THEN
        RAISE EXCEPTION 'event data changed after preview; refresh the preview before confirming';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_catalog.jsonb_each_text(v_preview -> 'deleteCounts') AS item(key, value)
        WHERE item.value::BIGINT > 0
    ) THEN
        RAISE EXCEPTION 'there is no event data left in this reset scope';
    END IF;

    PERFORM pg_catalog.set_config('app.audit_reason', v_reason, TRUE);

    -- Reopen submitted rows in this same transaction first. This invokes the
    -- existing audited state-transition trigger before the rows are removed.
    UPDATE public.evaluations
       SET status = 'draft', submitted_at = NULL
     WHERE status = 'submitted';
    DELETE FROM public.evaluation_scores;
    DELETE FROM public.evaluations;
    UPDATE public.judge_evaluation_sets
       SET status = 'open', submitted_at = NULL, updated_at = CURRENT_TIMESTAMP
     WHERE status = 'submitted';

    IF p_scope = 'full_event_data' THEN
        DELETE FROM public.project_members;
        DELETE FROM public.projects;
        DELETE FROM public.judge_category_assignments;
    END IF;

    v_deleted := v_preview -> 'deleteCounts';
    INSERT INTO public.audit_log_entries (
        actor_user_id, action_key, target_type, reason, before_data, after_data
    ) VALUES (
        v_actor,
        CASE p_scope WHEN 'test_evaluations' THEN 'event.test_evaluations_reset' ELSE 'event.full_data_reset' END,
        'event',
        v_reason,
        v_preview,
        pg_catalog.jsonb_build_object(
            'deletedCounts', v_deleted,
            'judgeSetsReopened', v_preview #> '{deleteCounts,judge_sets_to_reopen}',
            'submissionHistoryPreserved', TRUE,
            'auditHistoryPreserved', TRUE
        )
    );

    RETURN pg_catalog.jsonb_build_object(
        'scope', p_scope,
        'deletedCounts', v_deleted,
        'submissionHistoryPreserved', TRUE,
        'auditHistoryPreserved', TRUE
    );
END;
$$;
ALTER FUNCTION public.execute_super_admin_reset(TEXT, TEXT, TEXT, JSONB) OWNER TO techverse_owner;

REVOKE ALL ON FUNCTION public.preview_super_admin_reset(TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.execute_super_admin_reset(TEXT, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.preview_super_admin_reset(TEXT) TO techverse_app;
GRANT EXECUTE ON FUNCTION public.execute_super_admin_reset(TEXT, TEXT, TEXT, JSONB) TO techverse_app;

COMMIT;
