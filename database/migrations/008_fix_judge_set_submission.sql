-- Fix: submit_current_judge_evaluation_set() always failed with
--   ERROR: column reference "judge_user_id" is ambiguous
-- Its RETURNS TABLE (judge_user_id, submission_no, submitted_at) output columns
-- are PL/pgSQL variables that collide with unqualified column names such as
-- "ON CONFLICT (judge_user_id)". The body never reads those output variables
-- (it uses v_judge, v_next_no, v_submitted_at), so ambiguous names must mean
-- table columns. The body below is copied verbatim from 003 with only the
-- "#variable_conflict use_column" directive added. CREATE OR REPLACE keeps the
-- owner, SECURITY DEFINER, search_path and EXECUTE grants.
-- Apply after 007 as a trusted operator: psql -X -v ON_ERROR_STOP=1 -f this file.
BEGIN;

SET LOCAL ROLE techverse_owner;

CREATE OR REPLACE FUNCTION public.submit_current_judge_evaluation_set()
RETURNS TABLE (judge_user_id UUID, submission_no INTEGER, submitted_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
#variable_conflict use_column
DECLARE
    v_judge UUID;
    v_role TEXT;
    v_status TEXT;
    v_next_no INTEGER;
    v_project_count INTEGER;
    v_submitted_at TIMESTAMPTZ := CURRENT_TIMESTAMP;
    v_snapshot JSONB;
BEGIN
    v_judge := public.current_app_user_id();
    v_role := public.current_app_role();
    IF v_role <> 'judge' OR v_judge IS NULL OR NOT EXISTS (
        SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id=u.role_id
         WHERE u.user_id=v_judge AND u.is_active AND r.role_key='judge'
    ) THEN
        RAISE EXCEPTION 'an active authenticated judge is required';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.judge_category_assignments a WHERE a.judge_user_id=v_judge AND a.is_active) THEN
        RAISE EXCEPTION 'judge has no active category assignment';
    END IF;
    INSERT INTO public.judge_evaluation_sets(judge_user_id) VALUES (v_judge)
    ON CONFLICT (judge_user_id) DO NOTHING;
    SELECT s.status, s.submission_no INTO v_status, v_next_no
      FROM public.judge_evaluation_sets s WHERE s.judge_user_id=v_judge FOR UPDATE;
    IF v_status <> 'open' THEN RAISE EXCEPTION 'evaluation set is already submitted'; END IF;

    -- Serialize submission with category/project changes and concurrent score writes.
    PERFORM 1
      FROM public.judge_category_assignments a
      JOIN public.categories c ON c.category_id=a.category_id AND c.is_active
      JOIN public.projects p ON p.category_id=a.category_id AND p.is_active
     WHERE a.judge_user_id=v_judge AND a.is_active
     ORDER BY a.category_id,p.project_id
     FOR SHARE OF a,p;
    PERFORM 1
      FROM public.evaluations e
      JOIN public.judge_evaluation_scope s ON s.project_id=e.project_id AND s.judge_user_id=e.judge_user_id
     WHERE e.judge_user_id=v_judge
     ORDER BY e.evaluation_id
     FOR UPDATE OF e;

    SELECT COUNT(*) INTO v_project_count FROM public.judge_evaluation_scope s WHERE s.judge_user_id=v_judge;
    IF v_project_count = 0 THEN RAISE EXCEPTION 'judge has no eligible assigned projects'; END IF;
    IF EXISTS (
        SELECT 1 FROM public.judge_evaluation_scope s
        LEFT JOIN public.evaluations e ON e.judge_user_id=s.judge_user_id AND e.project_id=s.project_id
        WHERE s.judge_user_id=v_judge AND (e.evaluation_id IS NULL OR e.status <> 'draft'
          OR (SELECT COUNT(*) FROM public.rubric_criteria c WHERE c.rubric_id=e.rubric_id) <> 5
          OR (SELECT COUNT(*) FROM public.evaluation_scores sc WHERE sc.evaluation_id=e.evaluation_id AND sc.rubric_id=e.rubric_id) <> 5)
    ) THEN
        RAISE EXCEPTION 'every eligible assigned project must have a draft with all five criterion scores';
    END IF;

    UPDATE public.evaluations e SET status='submitted', submitted_at=v_submitted_at
      FROM public.judge_evaluation_scope s
     WHERE s.judge_user_id=v_judge AND e.judge_user_id=v_judge AND e.project_id=s.project_id AND e.status='draft';

    v_next_no := v_next_no + 1;
    UPDATE public.judge_evaluation_sets s
       SET status='submitted', submission_no=v_next_no, submitted_at=v_submitted_at, updated_at=v_submitted_at
     WHERE s.judge_user_id=v_judge;

    SELECT COALESCE(jsonb_agg(project_row.entry ORDER BY project_row.project_id), '[]'::jsonb)
      INTO v_snapshot
      FROM (
        SELECT p.project_id,
               jsonb_build_object('project_id',p.project_id,'project_name',p.project_name,
                   'evaluation_id',e.evaluation_id,'rubric_id',e.rubric_id,
                   'scores',(SELECT COALESCE(jsonb_agg(jsonb_build_object('criterion_id',sc.criterion_id,
                                'criterion_name',c.criterion_name,'score',sc.score) ORDER BY c.sort_order),'[]'::jsonb)
                               FROM public.evaluation_scores sc JOIN public.rubric_criteria c
                                 ON c.rubric_id=sc.rubric_id AND c.criterion_id=sc.criterion_id
                              WHERE sc.evaluation_id=e.evaluation_id)) AS entry
          FROM public.judge_evaluation_scope s
          JOIN public.projects p ON p.project_id=s.project_id
          JOIN public.evaluations e ON e.project_id=p.project_id AND e.judge_user_id=v_judge
         WHERE s.judge_user_id=v_judge
      ) project_row;
    INSERT INTO public.judge_evaluation_submission_history(judge_user_id,submission_no,submitted_at,score_snapshot)
    VALUES (v_judge,v_next_no,v_submitted_at,v_snapshot);
    INSERT INTO public.audit_log_entries(actor_user_id,action_key,target_type,target_id,after_data)
    VALUES (v_judge,'evaluation_set.submitted','judge_evaluation_set',v_judge,
            jsonb_build_object('submission_no',v_next_no,'project_count',v_project_count));
    RETURN QUERY SELECT v_judge,v_next_no,v_submitted_at;
END;
$$;

COMMIT;
