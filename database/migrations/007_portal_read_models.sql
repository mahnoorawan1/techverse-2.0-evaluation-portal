-- Narrow read models for the public event catalogue and authenticated
-- supervisor screens. The browser never receives direct PostgreSQL access.
-- Apply after migration 006, as a trusted operator using SET ROLE techverse_owner.
BEGIN;

SET LOCAL ROLE techverse_owner;

CREATE OR REPLACE FUNCTION public.list_public_event_catalog()
RETURNS TABLE (
    category_id UUID,
    category_key TEXT,
    category_name TEXT,
    project_id UUID,
    project_name TEXT,
    participation_status TEXT
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT c.category_id, c.category_key, c.display_name,
           p.project_id, p.project_name, p.participation_status
      FROM public.categories AS c
      JOIN public.projects AS p ON p.category_id = c.category_id
     WHERE c.is_active AND p.is_active
     ORDER BY c.display_name, p.project_name
$$;

ALTER FUNCTION public.list_public_event_catalog() OWNER TO techverse_owner;
REVOKE ALL ON FUNCTION public.list_public_event_catalog() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_public_event_catalog() TO techverse_app;

CREATE OR REPLACE FUNCTION public.list_admin_judge_progress()
RETURNS TABLE (
    judge_user_id UUID,
    judge_display_name TEXT,
    category_id UUID,
    category_key TEXT,
    category_name TEXT,
    assigned_project_count INTEGER,
    required_project_count INTEGER,
    submitted_project_count INTEGER,
    submission_status TEXT,
    submission_no INTEGER,
    submitted_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_actor UUID := public.current_app_user_id();
    v_role TEXT := public.current_app_role();
BEGIN
    IF v_role IS NULL OR v_role NOT IN ('admin', 'super_admin') OR v_actor IS NULL
       OR NOT EXISTS (
           SELECT 1
             FROM public.users AS actor
             JOIN public.roles AS actor_role ON actor_role.role_id = actor.role_id
            WHERE actor.user_id = v_actor AND actor.is_active
              AND actor_role.role_key = v_role
       ) THEN
        RAISE EXCEPTION 'an active admin session is required';
    END IF;

    RETURN QUERY
    SELECT judge.user_id,
           judge.display_name,
           category.category_id,
           category.category_key,
           category.display_name,
           COUNT(DISTINCT project.project_id)::INTEGER,
           COUNT(DISTINCT project.project_id) FILTER (
               WHERE project.participation_status IN ('registered', 'exhibited')
           )::INTEGER,
           COUNT(DISTINCT evaluation.project_id) FILTER (
               WHERE project.participation_status IN ('registered', 'exhibited')
                 AND evaluation.status = 'submitted'
           )::INTEGER,
           COALESCE(evaluation_set.status, 'open'),
           COALESCE(evaluation_set.submission_no, 0),
           evaluation_set.submitted_at
      FROM public.users AS judge
      JOIN public.roles AS judge_role ON judge_role.role_id = judge.role_id
      LEFT JOIN public.judge_category_assignments AS assignment
        ON assignment.judge_user_id = judge.user_id AND assignment.is_active
      LEFT JOIN public.categories AS category
        ON category.category_id = assignment.category_id AND category.is_active
      LEFT JOIN public.projects AS project
        ON project.category_id = category.category_id AND project.is_active
      LEFT JOIN public.evaluations AS evaluation
        ON evaluation.judge_user_id = judge.user_id
       AND evaluation.project_id = project.project_id
      LEFT JOIN public.judge_evaluation_sets AS evaluation_set
        ON evaluation_set.judge_user_id = judge.user_id
     WHERE judge_role.role_key = 'judge' AND judge.is_active
     GROUP BY judge.user_id, judge.display_name, category.category_id,
              category.category_key, category.display_name,
              evaluation_set.status, evaluation_set.submission_no,
              evaluation_set.submitted_at
     ORDER BY category.display_name NULLS LAST, judge.display_name;
END;
$$;

ALTER FUNCTION public.list_admin_judge_progress() OWNER TO techverse_owner;
REVOKE ALL ON FUNCTION public.list_admin_judge_progress() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_admin_judge_progress() TO techverse_app;

CREATE OR REPLACE FUNCTION public.list_admin_evaluation_details()
RETURNS TABLE (
    evaluation_id UUID,
    judge_user_id UUID,
    judge_display_name TEXT,
    project_id UUID,
    project_name TEXT,
    category_id UUID,
    category_name TEXT,
    evaluation_status TEXT,
    submitted_at TIMESTAMPTZ,
    criterion_id UUID,
    criterion_name TEXT,
    criterion_order SMALLINT,
    score SMALLINT
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_actor UUID := public.current_app_user_id();
    v_role TEXT := public.current_app_role();
BEGIN
    IF v_role IS NULL OR v_role NOT IN ('admin', 'super_admin') OR v_actor IS NULL
       OR NOT EXISTS (
           SELECT 1
             FROM public.users AS actor
             JOIN public.roles AS actor_role ON actor_role.role_id = actor.role_id
            WHERE actor.user_id = v_actor AND actor.is_active
              AND actor_role.role_key = v_role
       ) THEN
        RAISE EXCEPTION 'an active admin session is required';
    END IF;

    RETURN QUERY
    SELECT evaluation.evaluation_id, evaluation.judge_user_id,
           judge.display_name, project.project_id, project.project_name,
           category.category_id, category.display_name,
           evaluation.status, evaluation.submitted_at,
           criterion.criterion_id, criterion.criterion_name,
           criterion.sort_order, score.score
      FROM public.evaluations AS evaluation
      JOIN public.users AS judge ON judge.user_id = evaluation.judge_user_id
      JOIN public.projects AS project ON project.project_id = evaluation.project_id
      JOIN public.categories AS category ON category.category_id = evaluation.category_id
      JOIN public.rubric_criteria AS criterion ON criterion.rubric_id = evaluation.rubric_id
      LEFT JOIN public.evaluation_scores AS score
        ON score.evaluation_id = evaluation.evaluation_id
       AND score.rubric_id = evaluation.rubric_id
       AND score.criterion_id = criterion.criterion_id
     ORDER BY category.display_name, project.project_name,
              judge.display_name, criterion.sort_order;
END;
$$;

ALTER FUNCTION public.list_admin_evaluation_details() OWNER TO techverse_owner;
REVOKE ALL ON FUNCTION public.list_admin_evaluation_details() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_admin_evaluation_details() TO techverse_app;

CREATE OR REPLACE FUNCTION public.list_super_admin_accounts()
RETURNS TABLE (
    user_id UUID,
    login_id TEXT,
    display_name TEXT,
    role_key TEXT,
    is_active BOOLEAN,
    must_change_password BOOLEAN,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_actor UUID := public.current_app_user_id();
BEGIN
    IF public.current_app_role() IS DISTINCT FROM 'super_admin' OR v_actor IS NULL
       OR NOT EXISTS (
           SELECT 1
             FROM public.users AS actor
             JOIN public.roles AS actor_role ON actor_role.role_id = actor.role_id
            WHERE actor.user_id = v_actor AND actor.is_active
              AND actor_role.role_key = 'super_admin'
       ) THEN
        RAISE EXCEPTION 'an active super_admin session is required';
    END IF;

    RETURN QUERY
    SELECT account.user_id, account.login_id, account.display_name,
           account_role.role_key, account.is_active,
           account.must_change_password, account.created_at
      FROM public.users AS account
      JOIN public.roles AS account_role ON account_role.role_id = account.role_id
     ORDER BY account_role.role_key, account.display_name;
END;
$$;

ALTER FUNCTION public.list_super_admin_accounts() OWNER TO techverse_owner;
REVOKE ALL ON FUNCTION public.list_super_admin_accounts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_super_admin_accounts() TO techverse_app;

COMMIT;
