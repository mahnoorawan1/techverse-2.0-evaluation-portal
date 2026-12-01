-- Event participation and judge-wide submit/reopen workflow.
-- Run as SET ROLE techverse_owner after 002_application_roles.sql.
BEGIN;

ALTER TABLE public.projects
    ADD COLUMN IF NOT EXISTS participation_status TEXT NOT NULL DEFAULT 'registered',
    ADD COLUMN IF NOT EXISTS participation_reason TEXT,
    ADD COLUMN IF NOT EXISTS participation_updated_by_user_id UUID REFERENCES public.users(user_id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS participation_updated_at TIMESTAMPTZ;

ALTER TABLE public.projects DROP CONSTRAINT IF EXISTS projects_participation_status_check;
ALTER TABLE public.projects ADD CONSTRAINT projects_participation_status_check
    CHECK (participation_status IN ('registered', 'exhibited', 'not_exhibited', 'withdrawn'));

CREATE TABLE IF NOT EXISTS public.judge_evaluation_sets (
    judge_user_id UUID PRIMARY KEY REFERENCES public.users(user_id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'open',
    submission_no INTEGER NOT NULL DEFAULT 0,
    submitted_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT judge_evaluation_sets_status_check CHECK (status IN ('open', 'submitted')),
    CONSTRAINT judge_evaluation_sets_submission_no_check CHECK (submission_no >= 0),
    CONSTRAINT judge_evaluation_sets_submission_state_check CHECK (
        (status = 'open' AND submitted_at IS NULL)
        OR (status = 'submitted' AND submitted_at IS NOT NULL AND submission_no > 0)
    )
);

CREATE TABLE IF NOT EXISTS public.judge_evaluation_submission_history (
    judge_user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
    submission_no INTEGER NOT NULL,
    submitted_at TIMESTAMPTZ NOT NULL,
    score_snapshot JSONB NOT NULL,
    PRIMARY KEY (judge_user_id, submission_no),
    CONSTRAINT judge_evaluation_history_submission_no_check CHECK (submission_no > 0),
    CONSTRAINT judge_evaluation_history_snapshot_check CHECK (pg_catalog.jsonb_typeof(score_snapshot) = 'array')
);

ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_sessions_owner_policy ON public.user_sessions;
CREATE POLICY user_sessions_owner_policy ON public.user_sessions
    FOR ALL TO techverse_owner USING (TRUE) WITH CHECK (TRUE);
DROP POLICY IF EXISTS user_sessions_read_policy ON public.user_sessions;
CREATE POLICY user_sessions_read_policy ON public.user_sessions FOR SELECT
    USING (public.current_app_role()='super_admin' OR user_id=public.current_app_user_id());
DROP POLICY IF EXISTS user_sessions_insert_policy ON public.user_sessions;
CREATE POLICY user_sessions_insert_policy ON public.user_sessions FOR INSERT
    WITH CHECK (user_id=public.current_app_user_id() AND EXISTS (
        SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id=u.role_id
         WHERE u.user_id=user_sessions.user_id AND u.is_active AND r.role_key=public.current_app_role()
    ));
DROP POLICY IF EXISTS user_sessions_update_policy ON public.user_sessions;
CREATE POLICY user_sessions_update_policy ON public.user_sessions FOR UPDATE
    USING (user_id=public.current_app_user_id())
    WITH CHECK (user_id=public.current_app_user_id());

CREATE OR REPLACE FUNCTION public.guard_user_session_update()
RETURNS TRIGGER LANGUAGE plpgsql
AS $$
BEGIN
    IF NEW.session_id IS DISTINCT FROM OLD.session_id
       OR NEW.user_id IS DISTINCT FROM OLD.user_id
       OR NEW.token_hash IS DISTINCT FROM OLD.token_hash
       OR NEW.created_at IS DISTINCT FROM OLD.created_at
       OR NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
        RAISE EXCEPTION 'session identity and expiry fields are immutable';
    END IF;
    IF OLD.revoked_at IS NOT NULL AND NEW.revoked_at IS DISTINCT FROM OLD.revoked_at THEN
        RAISE EXCEPTION 'a revoked session cannot be reactivated or rewritten';
    END IF;
    IF OLD.last_seen_at IS NOT NULL
       AND (NEW.last_seen_at IS NULL OR NEW.last_seen_at < OLD.last_seen_at) THEN
        RAISE EXCEPTION 'session activity time cannot move backwards';
    END IF;
    IF NEW.last_seen_at > CURRENT_TIMESTAMP + INTERVAL '5 minutes' THEN
        RAISE EXCEPTION 'session activity time cannot be set in the future';
    END IF;
    RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS user_sessions_guard_update_trg ON public.user_sessions;
CREATE TRIGGER user_sessions_guard_update_trg
BEFORE UPDATE ON public.user_sessions
FOR EACH ROW EXECUTE FUNCTION public.guard_user_session_update();

CREATE INDEX IF NOT EXISTS judge_evaluation_history_submitted_idx
    ON public.judge_evaluation_submission_history (submitted_at DESC);

INSERT INTO public.judge_evaluation_sets (judge_user_id)
SELECT DISTINCT a.judge_user_id
  FROM public.judge_category_assignments a
 WHERE a.is_active
ON CONFLICT (judge_user_id) DO NOTHING;

ALTER TABLE public.judge_evaluation_sets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_evaluation_sets FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS judge_evaluation_sets_owner_policy ON public.judge_evaluation_sets;
CREATE POLICY judge_evaluation_sets_owner_policy ON public.judge_evaluation_sets
    FOR ALL TO techverse_owner USING (TRUE) WITH CHECK (TRUE);
DROP POLICY IF EXISTS judge_evaluation_sets_read_policy ON public.judge_evaluation_sets;
CREATE POLICY judge_evaluation_sets_read_policy ON public.judge_evaluation_sets FOR SELECT
    USING (public.current_app_role() IN ('admin', 'super_admin')
        OR (public.current_app_role() = 'judge' AND judge_user_id = public.current_app_user_id()));

ALTER TABLE public.judge_evaluation_submission_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_evaluation_submission_history FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS judge_evaluation_history_owner_policy ON public.judge_evaluation_submission_history;
CREATE POLICY judge_evaluation_history_owner_policy ON public.judge_evaluation_submission_history
    FOR ALL TO techverse_owner USING (TRUE) WITH CHECK (TRUE);
DROP POLICY IF EXISTS judge_evaluation_history_read_policy ON public.judge_evaluation_submission_history;
CREATE POLICY judge_evaluation_history_read_policy ON public.judge_evaluation_submission_history FOR SELECT
    USING (public.current_app_role() IN ('admin', 'super_admin')
        OR (public.current_app_role() = 'judge' AND judge_user_id = public.current_app_user_id()));

CREATE OR REPLACE FUNCTION public.ensure_judge_evaluation_set()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE v_status TEXT;
BEGIN
    IF NEW.is_active THEN
        INSERT INTO public.judge_evaluation_sets (judge_user_id)
        VALUES (NEW.judge_user_id)
        ON CONFLICT (judge_user_id) DO NOTHING;
        SELECT s.status INTO v_status FROM public.judge_evaluation_sets s
         WHERE s.judge_user_id=NEW.judge_user_id FOR UPDATE;
        IF v_status='submitted' THEN
            RAISE EXCEPTION 'reopen the judge evaluation set before expanding the assignment scope';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

-- Resolve identity from the opaque cookie token digest, never from a request user ID.
CREATE OR REPLACE FUNCTION public.resolve_app_session(p_token_hash BYTEA)
RETURNS TABLE (session_id UUID, user_id UUID, role_key TEXT, must_change_password BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE v_session UUID; v_user UUID; v_role TEXT; v_must_change BOOLEAN;
BEGIN
    IF p_token_hash IS NULL OR pg_catalog.octet_length(p_token_hash)<>32 THEN
        RAISE EXCEPTION 'invalid session';
    END IF;
    SELECT s.session_id,s.user_id,r.role_key,u.must_change_password
      INTO v_session,v_user,v_role,v_must_change
      FROM public.user_sessions s
      JOIN public.users u ON u.user_id=s.user_id
      JOIN public.roles r ON r.role_id=u.role_id
     WHERE s.token_hash=p_token_hash AND s.revoked_at IS NULL
       AND s.expires_at>CURRENT_TIMESTAMP AND u.is_active;
    IF NOT FOUND THEN RAISE EXCEPTION 'invalid session'; END IF;
    PERFORM pg_catalog.set_config('app.user_id',v_user::TEXT,TRUE);
    PERFORM pg_catalog.set_config('app.role',v_role,TRUE);
    PERFORM pg_catalog.set_config('app.audit_reason','',TRUE);
    RETURN QUERY SELECT v_session,v_user,v_role,v_must_change;
END;
$$;

-- Called after the backend verifies the submitted password and derives the user
-- identity from its database lookup. It accepts no client-provided account ID.
CREATE OR REPLACE FUNCTION public.create_current_user_session(
    p_session_id UUID, p_token_hash BYTEA, p_expires_at TIMESTAMPTZ
)
RETURNS UUID LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE v_user UUID; v_role TEXT;
BEGIN
    v_user := public.current_app_user_id(); v_role := public.current_app_role();
    IF v_user IS NULL OR v_role IS NULL OR p_token_hash IS NULL
       OR pg_catalog.octet_length(p_token_hash)<>32 OR p_expires_at<=CURRENT_TIMESTAMP
       OR NOT EXISTS (SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id=u.role_id
                       WHERE u.user_id=v_user AND u.is_active AND r.role_key=v_role) THEN
        RAISE EXCEPTION 'an active authenticated account is required to create a session';
    END IF;
    INSERT INTO public.user_sessions(session_id,user_id,token_hash,expires_at)
    VALUES (p_session_id,v_user,p_token_hash,p_expires_at);
    RETURN p_session_id;
END;
$$;

DROP TRIGGER IF EXISTS judge_category_assignment_set_trg ON public.judge_category_assignments;
CREATE TRIGGER judge_category_assignment_set_trg
AFTER INSERT OR UPDATE OF is_active ON public.judge_category_assignments
FOR EACH ROW EXECUTE FUNCTION public.ensure_judge_evaluation_set();

CREATE OR REPLACE VIEW public.judge_evaluation_scope
WITH (security_invoker = TRUE) AS
SELECT s.category_assignment_id, s.judge_user_id, s.category_id, s.project_id
  FROM public.judge_project_scope s
  JOIN public.projects p ON p.project_id = s.project_id
 WHERE p.participation_status IN ('registered', 'exhibited');

CREATE OR REPLACE FUNCTION public.validate_evaluation_assignment()
RETURNS TRIGGER LANGUAGE plpgsql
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
      FROM public.judge_category_assignments jca
      JOIN public.projects p ON p.project_id = NEW.project_id AND p.category_id = NEW.category_id
      JOIN public.categories c ON c.category_id = NEW.category_id
      JOIN public.users u ON u.user_id = NEW.judge_user_id
     WHERE jca.category_assignment_id = NEW.category_assignment_id
       AND jca.judge_user_id = NEW.judge_user_id AND jca.category_id = NEW.category_id;
    IF NOT FOUND OR NOT v_assignment_active OR NOT v_project_active OR NOT v_category_active
       OR NOT v_judge_active OR v_participation_status NOT IN ('registered', 'exhibited') THEN
        RAISE EXCEPTION 'evaluation requires an active judge, assignment, and eligible project';
    END IF;
    IF public.current_app_role() IS DISTINCT FROM 'judge'
       OR public.current_app_user_id() IS DISTINCT FROM NEW.judge_user_id
       OR EXISTS (SELECT 1 FROM public.judge_evaluation_sets s
                   WHERE s.judge_user_id=NEW.judge_user_id AND s.status='submitted') THEN
        RAISE EXCEPTION 'only a judge with an open evaluation set may create a draft';
    END IF;
    SELECT status INTO v_rubric_status FROM public.rubrics
     WHERE rubric_id = NEW.rubric_id AND category_id = NEW.category_id;
    IF NOT FOUND OR v_rubric_status <> 'published' THEN
        RAISE EXCEPTION 'evaluation requires a published rubric for its category';
    END IF;
    RETURN NEW;
END;
$$;

-- Individual evaluation rows cannot be finally submitted by direct application UPDATEs.
-- Only the SECURITY DEFINER set-submission routine below (owned by techverse_owner) may do so.
CREATE OR REPLACE FUNCTION public.validate_evaluation_submission()
RETURNS TRIGGER LANGUAGE plpgsql
AS $$
DECLARE v_criterion_count INTEGER; v_score_count INTEGER;
BEGIN
    IF NEW.status = 'submitted' AND OLD.status IS DISTINCT FROM 'submitted' THEN
        IF CURRENT_USER <> 'techverse_owner' THEN
            RAISE EXCEPTION 'submit the complete judge evaluation set through the submission routine';
        END IF;
        SELECT COUNT(*) INTO v_criterion_count FROM public.rubric_criteria WHERE rubric_id = NEW.rubric_id;
        SELECT COUNT(*) INTO v_score_count FROM public.evaluation_scores
         WHERE evaluation_id = NEW.evaluation_id AND rubric_id = NEW.rubric_id;
        IF v_criterion_count <> 5 OR v_score_count <> 5 THEN
            RAISE EXCEPTION 'all five rubric criteria must have valid scores before set submission';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

-- Keep assignment visibility broad enough to label Not Exhibited/Withdrawn projects for judges;
-- only judge_evaluation_scope excludes those projects from required score counts.
DROP POLICY IF EXISTS projects_admin_participation_update_policy ON public.projects;
CREATE POLICY projects_admin_participation_update_policy ON public.projects FOR UPDATE TO techverse_app
USING (public.current_app_role() IN ('admin', 'super_admin'))
WITH CHECK (public.current_app_role() IN ('admin', 'super_admin'));

DROP POLICY IF EXISTS evaluations_insert_policy ON public.evaluations;
CREATE POLICY evaluations_insert_policy ON public.evaluations FOR INSERT
WITH CHECK (public.current_app_role() = 'judge'
    AND judge_user_id = public.current_app_user_id()
    AND EXISTS (SELECT 1 FROM public.judge_evaluation_scope s
                 WHERE s.category_assignment_id=evaluations.category_assignment_id
                   AND s.judge_user_id=evaluations.judge_user_id
                   AND s.category_id=evaluations.category_id
                   AND s.project_id=evaluations.project_id));

CREATE OR REPLACE FUNCTION public.guard_project_participation_change()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE v_actor UUID; v_actor_role TEXT; v_reason TEXT;
BEGIN
    IF NEW.participation_status IS NOT DISTINCT FROM OLD.participation_status THEN
        IF NEW.participation_reason IS DISTINCT FROM OLD.participation_reason THEN
            RAISE EXCEPTION 'participation reason can only change with participation status';
        END IF;
        RETURN NEW;
    END IF;
    v_actor := public.current_app_user_id();
    v_actor_role := public.current_app_role();
    v_reason := NULLIF(pg_catalog.btrim(NEW.participation_reason), '');
    IF v_actor_role NOT IN ('admin', 'super_admin') OR v_actor IS NULL
       OR NOT EXISTS (SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id=u.role_id
                       WHERE u.user_id=v_actor AND u.is_active AND r.role_key=v_actor_role) THEN
        RAISE EXCEPTION 'only an active teacher admin or super admin may change participation status';
    END IF;
    IF NEW.participation_status IN ('not_exhibited', 'withdrawn') AND v_reason IS NULL THEN
        RAISE EXCEPTION 'Not Exhibited and Withdrawn statuses require a reason';
    END IF;
    IF NEW.participation_status IN ('registered', 'exhibited')
       AND OLD.participation_status IN ('not_exhibited', 'withdrawn')
       AND EXISTS (
           SELECT 1
             FROM public.judge_category_assignments a
             JOIN public.judge_evaluation_sets s ON s.judge_user_id=a.judge_user_id
            WHERE a.category_id=NEW.category_id AND a.is_active AND s.status='submitted'
       ) THEN
        RAISE EXCEPTION 'reopen affected judge evaluation sets before making this project eligible again';
    END IF;
    NEW.participation_reason := v_reason;
    NEW.participation_updated_by_user_id := v_actor;
    NEW.participation_updated_at := CURRENT_TIMESTAMP;
    NEW.updated_at := CURRENT_TIMESTAMP;
    INSERT INTO public.audit_log_entries(actor_user_id, action_key, target_type, target_id, reason, before_data, after_data)
    VALUES (v_actor, 'project.participation_changed', 'project', OLD.project_id, v_reason,
            pg_catalog.jsonb_build_object('status',OLD.participation_status),
            pg_catalog.jsonb_build_object('status',NEW.participation_status));
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS projects_participation_change_trg ON public.projects;
CREATE TRIGGER projects_participation_change_trg
BEFORE UPDATE OF participation_status, participation_reason ON public.projects
FOR EACH ROW EXECUTE FUNCTION public.guard_project_participation_change();

CREATE OR REPLACE FUNCTION public.submit_current_judge_evaluation_set()
RETURNS TABLE (judge_user_id UUID, submission_no INTEGER, submitted_at TIMESTAMPTZ)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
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

CREATE OR REPLACE FUNCTION public.reopen_judge_evaluation_set(p_judge_user_id UUID, p_reason TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE v_actor UUID; v_actor_role TEXT; v_reason TEXT; v_submission_no INTEGER; v_old_submitted_at TIMESTAMPTZ;
BEGIN
    v_actor := public.current_app_user_id();
    v_actor_role := public.current_app_role();
    v_reason := NULLIF(pg_catalog.btrim(p_reason), '');
    IF v_actor_role NOT IN ('admin','super_admin') OR v_actor IS NULL OR v_reason IS NULL
       OR NOT EXISTS (SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id=u.role_id
                       WHERE u.user_id=v_actor AND u.is_active AND r.role_key=v_actor_role) THEN
        RAISE EXCEPTION 'an active teacher admin or super admin and a non-empty reason are required';
    END IF;
    SELECT s.submission_no,s.submitted_at INTO v_submission_no,v_old_submitted_at
      FROM public.judge_evaluation_sets s WHERE s.judge_user_id=p_judge_user_id AND s.status='submitted' FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'judge evaluation set is not submitted'; END IF;

    PERFORM pg_catalog.set_config('app.audit_reason',v_reason,TRUE);
    -- Reopen every previously submitted row, including one for a project whose
    -- participation status changed after that submission. Only currently eligible
    -- projects will be required by the next submit operation.
    UPDATE public.evaluations e SET status='draft', submitted_at=NULL
     WHERE e.judge_user_id=p_judge_user_id AND e.status='submitted';
    UPDATE public.judge_evaluation_sets
       SET status='open', submitted_at=NULL, updated_at=CURRENT_TIMESTAMP
     WHERE judge_user_id=p_judge_user_id;
    INSERT INTO public.audit_log_entries(actor_user_id,action_key,target_type,target_id,reason,before_data,after_data)
    VALUES (v_actor,'evaluation_set.reopened','judge_evaluation_set',p_judge_user_id,v_reason,
            jsonb_build_object('status','submitted','submission_no',v_submission_no,'submitted_at',v_old_submitted_at),
            jsonb_build_object('status','open'));
END;
$$;

-- The backend should use this reason-bearing operation for submitted-score
-- corrections. The score trigger records the before/after values atomically.
CREATE OR REPLACE FUNCTION public.correct_submitted_evaluation_score(
    p_evaluation_id UUID, p_criterion_id UUID, p_score SMALLINT, p_reason TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE v_actor UUID; v_actor_role TEXT; v_reason TEXT; v_status TEXT; v_updated UUID;
BEGIN
    v_actor := public.current_app_user_id();
    v_actor_role := public.current_app_role();
    v_reason := NULLIF(pg_catalog.btrim(p_reason), '');
    IF v_actor_role NOT IN ('admin', 'super_admin') OR v_actor IS NULL OR v_reason IS NULL
       OR NOT EXISTS (SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id=u.role_id
                       WHERE u.user_id=v_actor AND u.is_active AND r.role_key=v_actor_role) THEN
        RAISE EXCEPTION 'an active admin or super admin and a non-empty reason are required';
    END IF;
    IF p_score IS NULL THEN RAISE EXCEPTION 'score is required'; END IF;
    SELECT e.status INTO v_status FROM public.evaluations e
     WHERE e.evaluation_id=p_evaluation_id FOR UPDATE;
    IF NOT FOUND OR v_status <> 'submitted' THEN
        RAISE EXCEPTION 'score correction requires a submitted evaluation';
    END IF;
    PERFORM pg_catalog.set_config('app.audit_reason', v_reason, TRUE);
    UPDATE public.evaluation_scores
       SET score=p_score
     WHERE evaluation_id=p_evaluation_id AND criterion_id=p_criterion_id
     RETURNING evaluation_id INTO v_updated;
    IF NOT FOUND THEN RAISE EXCEPTION 'evaluation criterion score does not exist'; END IF;
END;
$$;

-- Account administration is available only through these super-admin-checked routines.
-- The application role receives no INSERT or general UPDATE permission on users.
CREATE OR REPLACE FUNCTION public.create_application_account(
    p_user_id UUID,
    p_role_key TEXT,
    p_login_id TEXT,
    p_password_hash TEXT,
    p_display_name TEXT,
    p_reason TEXT
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE v_actor UUID; v_role_id SMALLINT; v_reason TEXT;
BEGIN
    v_actor := public.current_app_user_id();
    v_reason := NULLIF(pg_catalog.btrim(p_reason), '');
    IF public.current_app_role() <> 'super_admin' OR v_actor IS NULL OR v_reason IS NULL
       OR NOT EXISTS (SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id=u.role_id
                       WHERE u.user_id=v_actor AND u.is_active AND r.role_key='super_admin') THEN
        RAISE EXCEPTION 'only an active super admin may create accounts; a reason is required';
    END IF;
    IF p_role_key IS NULL OR p_role_key NOT IN ('judge','admin','super_admin') THEN
        RAISE EXCEPTION 'invalid application role';
    END IF;
    SELECT role_id INTO v_role_id FROM public.roles WHERE role_key=p_role_key;
    INSERT INTO public.users(user_id,role_id,login_id,password_hash,display_name)
    VALUES (p_user_id,v_role_id,p_login_id,p_password_hash,p_display_name);
    INSERT INTO public.audit_log_entries(actor_user_id,action_key,target_type,target_id,reason,after_data)
    VALUES (v_actor,'user.account_created','user',p_user_id,v_reason,
            pg_catalog.jsonb_build_object('role_key',p_role_key,'login_id',p_login_id,'display_name',p_display_name));
    RETURN p_user_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.change_application_account_role(
    p_target_user_id UUID, p_role_key TEXT, p_reason TEXT
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE v_actor UUID; v_reason TEXT; v_old_role TEXT; v_new_role_id SMALLINT; v_active BOOLEAN;
BEGIN
    v_actor := public.current_app_user_id(); v_reason := NULLIF(pg_catalog.btrim(p_reason), '');
    IF public.current_app_role() <> 'super_admin' OR v_actor IS NULL OR v_reason IS NULL
       OR NOT EXISTS (SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id=u.role_id
                       WHERE u.user_id=v_actor AND u.is_active AND r.role_key='super_admin') THEN
        RAISE EXCEPTION 'only an active super admin may change account roles; a reason is required';
    END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(74112002);
    IF p_target_user_id=v_actor THEN RAISE EXCEPTION 'a super admin cannot change their own role'; END IF;
    IF p_role_key IS NULL OR p_role_key NOT IN ('judge','admin','super_admin') THEN RAISE EXCEPTION 'invalid application role'; END IF;
    SELECT r.role_key,u.is_active INTO v_old_role,v_active
      FROM public.users u JOIN public.roles r ON r.role_id=u.role_id
     WHERE u.user_id=p_target_user_id FOR UPDATE OF u;
    IF NOT FOUND THEN RAISE EXCEPTION 'account does not exist'; END IF;
    IF v_old_role=p_role_key THEN RETURN; END IF;
    IF v_old_role='super_admin' AND p_role_key<>'super_admin' AND v_active
       AND (SELECT COUNT(*) FROM public.users u JOIN public.roles r ON r.role_id=u.role_id
             WHERE u.is_active AND r.role_key='super_admin') <= 1 THEN
        RAISE EXCEPTION 'cannot remove the final active super admin';
    END IF;
    SELECT role_id INTO v_new_role_id FROM public.roles WHERE role_key=p_role_key;
    UPDATE public.users SET role_id=v_new_role_id,updated_at=CURRENT_TIMESTAMP WHERE user_id=p_target_user_id;
    UPDATE public.user_sessions SET revoked_at=COALESCE(revoked_at,CURRENT_TIMESTAMP)
     WHERE user_id=p_target_user_id AND revoked_at IS NULL;
    INSERT INTO public.audit_log_entries(actor_user_id,action_key,target_type,target_id,reason,before_data,after_data)
    VALUES (v_actor,'user.role_changed','user',p_target_user_id,v_reason,
            pg_catalog.jsonb_build_object('role_key',v_old_role),pg_catalog.jsonb_build_object('role_key',p_role_key));
END;
$$;

CREATE OR REPLACE FUNCTION public.set_application_account_active(
    p_target_user_id UUID, p_is_active BOOLEAN, p_reason TEXT
)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE v_actor UUID; v_reason TEXT; v_old_active BOOLEAN; v_old_role TEXT;
BEGIN
    v_actor := public.current_app_user_id(); v_reason := NULLIF(pg_catalog.btrim(p_reason), '');
    IF public.current_app_role() <> 'super_admin' OR v_actor IS NULL OR v_reason IS NULL
       OR NOT EXISTS (SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id=u.role_id
                       WHERE u.user_id=v_actor AND u.is_active AND r.role_key='super_admin') THEN
        RAISE EXCEPTION 'only an active super admin may change account status; a reason is required';
    END IF;
    IF p_is_active IS NULL THEN RAISE EXCEPTION 'account active status is required'; END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(74112002);
    IF p_target_user_id=v_actor THEN RAISE EXCEPTION 'a super admin cannot deactivate their own account'; END IF;
    SELECT u.is_active,r.role_key INTO v_old_active,v_old_role
      FROM public.users u JOIN public.roles r ON r.role_id=u.role_id
     WHERE u.user_id=p_target_user_id FOR UPDATE OF u;
    IF NOT FOUND THEN RAISE EXCEPTION 'account does not exist'; END IF;
    IF v_old_active=p_is_active THEN RETURN; END IF;
    IF NOT p_is_active AND v_old_role='super_admin'
       AND (SELECT COUNT(*) FROM public.users u JOIN public.roles r ON r.role_id=u.role_id
             WHERE u.is_active AND r.role_key='super_admin') <= 1 THEN
        RAISE EXCEPTION 'cannot deactivate the final active super admin';
    END IF;
    UPDATE public.users SET is_active=p_is_active,updated_at=CURRENT_TIMESTAMP WHERE user_id=p_target_user_id;
    IF NOT p_is_active THEN
        UPDATE public.user_sessions SET revoked_at=COALESCE(revoked_at,CURRENT_TIMESTAMP)
         WHERE user_id=p_target_user_id AND revoked_at IS NULL;
    END IF;
    INSERT INTO public.audit_log_entries(actor_user_id,action_key,target_type,target_id,reason,before_data,after_data)
    VALUES (v_actor,'user.status_changed','user',p_target_user_id,v_reason,
            pg_catalog.jsonb_build_object('is_active',v_old_active),pg_catalog.jsonb_build_object('is_active',p_is_active));
END;
$$;

CREATE OR REPLACE VIEW public.competitive_project_results
WITH (security_invoker = TRUE) AS
WITH active_judge_counts AS (
    SELECT a.category_id, COUNT(DISTINCT a.judge_user_id)::INTEGER AS judge_count
      FROM public.judge_category_assignments a
      JOIN public.users u ON u.user_id=a.judge_user_id AND u.is_active
     WHERE a.is_active
     GROUP BY a.category_id
), judge_totals AS (
    SELECT e.project_id,e.category_id,e.judge_user_id,SUM(sc.score)::NUMERIC AS total_score
      FROM public.evaluations e JOIN public.evaluation_scores sc ON sc.evaluation_id=e.evaluation_id
     WHERE e.status='submitted'
     GROUP BY e.project_id,e.category_id,e.judge_user_id
)
SELECT p.project_id,p.project_name,p.category_id,COUNT(DISTINCT jt.judge_user_id)::INTEGER AS submitted_judge_count,
       AVG(jt.total_score) AS average_score_out_of_50
  FROM public.projects p
  JOIN active_judge_counts ajc ON ajc.category_id=p.category_id
  JOIN judge_totals jt ON jt.project_id=p.project_id AND jt.category_id=p.category_id
 WHERE p.is_active AND p.participation_status='exhibited'
   AND public.current_app_role() IN ('admin','super_admin')
   AND EXISTS (SELECT 1 FROM public.categories c WHERE c.category_id=p.category_id AND c.is_active)
   AND NOT EXISTS (
       SELECT 1 FROM public.judge_category_assignments a
       JOIN public.users u ON u.user_id=a.judge_user_id AND u.is_active
       LEFT JOIN public.judge_evaluation_sets s ON s.judge_user_id=a.judge_user_id
        WHERE a.category_id=p.category_id AND a.is_active
          AND (s.status IS DISTINCT FROM 'submitted' OR NOT EXISTS (
              SELECT 1 FROM public.evaluations e WHERE e.project_id=p.project_id
                AND e.judge_user_id=a.judge_user_id AND e.status='submitted'))
   )
 GROUP BY p.project_id,p.project_name,p.category_id,ajc.judge_count
HAVING COUNT(DISTINCT jt.judge_user_id)=ajc.judge_count;

-- Immutable submission snapshots preserve every judge-wide final submission.
CREATE OR REPLACE FUNCTION public.reject_evaluation_history_mutation()
RETURNS TRIGGER LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'judge evaluation submission history is append-only';
END;
$$;
DROP TRIGGER IF EXISTS judge_evaluation_history_immutable_trg ON public.judge_evaluation_submission_history;
CREATE TRIGGER judge_evaluation_history_immutable_trg
BEFORE UPDATE OR DELETE ON public.judge_evaluation_submission_history
FOR EACH ROW EXECUTE FUNCTION public.reject_evaluation_history_mutation();

REVOKE UPDATE ON public.evaluations FROM techverse_app;
REVOKE INSERT, UPDATE ON public.user_sessions FROM techverse_app;
GRANT UPDATE (last_seen_at, revoked_at) ON public.user_sessions TO techverse_app;
GRANT UPDATE (participation_status, participation_reason) ON public.projects TO techverse_app;
GRANT SELECT ON public.judge_evaluation_sets, public.judge_evaluation_submission_history,
                public.judge_evaluation_scope, public.competitive_project_results TO techverse_app;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.judge_evaluation_sets,
    public.judge_evaluation_submission_history FROM techverse_app;
REVOKE ALL ON FUNCTION public.submit_current_judge_evaluation_set() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.reopen_judge_evaluation_set(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.resolve_app_session(BYTEA) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_current_user_session(UUID, BYTEA, TIMESTAMPTZ) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.create_application_account(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.change_application_account_role(UUID, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_application_account_active(UUID, BOOLEAN, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.correct_submitted_evaluation_score(UUID, UUID, SMALLINT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_current_judge_evaluation_set() TO techverse_app;
GRANT EXECUTE ON FUNCTION public.reopen_judge_evaluation_set(UUID, TEXT) TO techverse_app;
GRANT EXECUTE ON FUNCTION public.resolve_app_session(BYTEA) TO techverse_app;
GRANT EXECUTE ON FUNCTION public.create_current_user_session(UUID, BYTEA, TIMESTAMPTZ) TO techverse_app;
GRANT EXECUTE ON FUNCTION public.create_application_account(UUID, TEXT, TEXT, TEXT, TEXT, TEXT) TO techverse_app;
GRANT EXECUTE ON FUNCTION public.change_application_account_role(UUID, TEXT, TEXT) TO techverse_app;
GRANT EXECUTE ON FUNCTION public.set_application_account_active(UUID, BOOLEAN, TEXT) TO techverse_app;
GRANT EXECUTE ON FUNCTION public.correct_submitted_evaluation_score(UUID, UUID, SMALLINT, TEXT) TO techverse_app;

COMMIT;
