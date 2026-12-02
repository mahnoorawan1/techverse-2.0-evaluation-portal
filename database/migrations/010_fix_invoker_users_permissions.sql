-- Fix 42501 permission denied errors on public.users when the restricted runtime
-- role (which has no direct SELECT access to public.users) triggers assignment/
-- evaluation validation or reads public.competitive_project_results.
-- Apply after 009_super_admin_reset_controls.sql as a trusted operator.
BEGIN;

SET LOCAL ROLE techverse_owner;

CREATE OR REPLACE FUNCTION public.validate_judge_category_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_judge_role TEXT;
    v_judge_active BOOLEAN;
    v_actor_role TEXT;
    v_actor_active BOOLEAN;
BEGIN
    IF TG_OP = 'INSERT' OR NEW.is_active THEN
        SELECT r.role_key, u.is_active
          INTO v_judge_role, v_judge_active
          FROM public.users AS u
          JOIN public.roles AS r ON r.role_id = u.role_id
         WHERE u.user_id = NEW.judge_user_id;
        IF NOT FOUND OR v_judge_role <> 'judge' OR NOT v_judge_active THEN
            RAISE EXCEPTION 'category assignment requires an active judge account';
        END IF;

        SELECT r.role_key, u.is_active
          INTO v_actor_role, v_actor_active
          FROM public.users AS u
          JOIN public.roles AS r ON r.role_id = u.role_id
         WHERE u.user_id = NEW.assigned_by_user_id;
        IF NOT FOUND
           OR v_actor_role NOT IN ('admin', 'super_admin')
           OR NOT v_actor_active
           OR public.current_app_user_id() IS DISTINCT FROM NEW.assigned_by_user_id
           OR public.current_app_role() IS DISTINCT FROM v_actor_role THEN
            RAISE EXCEPTION 'category assignment requires an active, correctly identified admin';
        END IF;

        IF NEW.is_active AND NOT EXISTS (
            SELECT 1
              FROM public.categories AS c
             WHERE c.category_id = NEW.category_id
               AND c.is_active
        ) THEN
            RAISE EXCEPTION 'category assignment requires an active academic category';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION public.validate_judge_category_assignment() OWNER TO techverse_owner;
REVOKE ALL ON FUNCTION public.validate_judge_category_assignment() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.validate_evaluation_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_assignment_active BOOLEAN;
    v_project_active BOOLEAN;
    v_category_active BOOLEAN;
    v_judge_active BOOLEAN;
    v_participation_status TEXT;
    v_rubric_status TEXT;
BEGIN
    IF NEW.status <> 'draft' OR NEW.submitted_at IS NOT NULL THEN
        RAISE EXCEPTION 'evaluations must be created as drafts';
    END IF;
    SELECT jca.is_active, p.is_active, c.is_active, u.is_active, p.participation_status
      INTO v_assignment_active, v_project_active, v_category_active, v_judge_active, v_participation_status
      FROM public.judge_category_assignments AS jca
      JOIN public.projects AS p ON p.project_id = NEW.project_id AND p.category_id = NEW.category_id
      JOIN public.categories AS c ON c.category_id = NEW.category_id
      JOIN public.users AS u ON u.user_id = NEW.judge_user_id
     WHERE jca.category_assignment_id = NEW.category_assignment_id
       AND jca.judge_user_id = NEW.judge_user_id
       AND jca.category_id = NEW.category_id;
    IF NOT FOUND OR NOT v_assignment_active OR NOT v_project_active OR NOT v_category_active
       OR NOT v_judge_active OR v_participation_status NOT IN ('registered', 'exhibited') THEN
        RAISE EXCEPTION 'evaluation requires an active judge, assignment, and eligible project';
    END IF;
    IF public.current_app_role() IS DISTINCT FROM 'judge'
       OR public.current_app_user_id() IS DISTINCT FROM NEW.judge_user_id
       OR EXISTS (
           SELECT 1
             FROM public.judge_evaluation_sets AS s
            WHERE s.judge_user_id = NEW.judge_user_id
              AND s.status = 'submitted'
       ) THEN
        RAISE EXCEPTION 'only a judge with an open evaluation set may create a draft';
    END IF;
    SELECT status
      INTO v_rubric_status
      FROM public.rubrics
     WHERE rubric_id = NEW.rubric_id
       AND category_id = NEW.category_id;
    IF NOT FOUND OR v_rubric_status <> 'published' THEN
        RAISE EXCEPTION 'evaluation requires a published rubric for its category';
    END IF;
    RETURN NEW;
END;
$$;
ALTER FUNCTION public.validate_evaluation_assignment() OWNER TO techverse_owner;
REVOKE ALL ON FUNCTION public.validate_evaluation_assignment() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.is_active_judge_for_results(p_user_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
    SELECT public.current_app_role() IN ('admin', 'super_admin')
       AND p_user_id IS NOT NULL
       AND EXISTS (
           SELECT 1
             FROM public.users AS u
             JOIN public.roles AS r ON r.role_id = u.role_id
            WHERE u.user_id = p_user_id
              AND u.is_active
              AND r.role_key = 'judge'
       )
$$;
ALTER FUNCTION public.is_active_judge_for_results(UUID) OWNER TO techverse_owner;
REVOKE ALL ON FUNCTION public.is_active_judge_for_results(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_active_judge_for_results(UUID) TO techverse_app;

CREATE OR REPLACE VIEW public.competitive_project_results
WITH (security_invoker = TRUE) AS
WITH active_judge_counts AS (
    SELECT a.category_id, COUNT(DISTINCT a.judge_user_id)::INTEGER AS judge_count
      FROM public.judge_category_assignments AS a
     WHERE a.is_active
       AND public.is_active_judge_for_results(a.judge_user_id)
     GROUP BY a.category_id
), judge_totals AS (
    SELECT e.project_id, e.category_id, e.judge_user_id, SUM(sc.score)::NUMERIC AS total_score
      FROM public.evaluations AS e
      JOIN public.evaluation_scores AS sc ON sc.evaluation_id = e.evaluation_id
     WHERE e.status = 'submitted'
     GROUP BY e.project_id, e.category_id, e.judge_user_id
)
SELECT p.project_id,
       p.project_name,
       p.category_id,
       COUNT(DISTINCT jt.judge_user_id)::INTEGER AS submitted_judge_count,
       AVG(jt.total_score) AS average_score_out_of_50
  FROM public.projects AS p
  JOIN active_judge_counts AS ajc ON ajc.category_id = p.category_id
  JOIN judge_totals AS jt ON jt.project_id = p.project_id AND jt.category_id = p.category_id
 WHERE p.is_active
   AND p.participation_status = 'exhibited'
   AND public.current_app_role() IN ('admin', 'super_admin')
   AND EXISTS (
       SELECT 1
         FROM public.categories AS c
        WHERE c.category_id = p.category_id
          AND c.is_active
   )
   AND NOT EXISTS (
       SELECT 1
         FROM public.judge_category_assignments AS a
         LEFT JOIN public.judge_evaluation_sets AS s ON s.judge_user_id = a.judge_user_id
        WHERE a.category_id = p.category_id
          AND a.is_active
          AND public.is_active_judge_for_results(a.judge_user_id)
          AND (
              s.status IS DISTINCT FROM 'submitted'
              OR NOT EXISTS (
                  SELECT 1
                    FROM public.evaluations AS e
                   WHERE e.project_id = p.project_id
                     AND e.judge_user_id = a.judge_user_id
                     AND e.status = 'submitted'
              )
          )
   )
 GROUP BY p.project_id, p.project_name, p.category_id, ajc.judge_count
HAVING COUNT(DISTINCT jt.judge_user_id) = ajc.judge_count;

COMMIT;
