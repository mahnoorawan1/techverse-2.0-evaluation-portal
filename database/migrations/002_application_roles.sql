-- Adds the distinct application-level super_admin role without changing migration 001.
-- Run as SET ROLE techverse_owner after 001_initial_schema.sql.
BEGIN;

ALTER TABLE public.roles DROP CONSTRAINT IF EXISTS roles_role_key_check;
ALTER TABLE public.roles
    ADD CONSTRAINT roles_role_key_check
    CHECK (role_key IN ('judge', 'admin', 'super_admin'));

INSERT INTO public.roles (role_key)
VALUES ('super_admin')
ON CONFLICT (role_key) DO NOTHING;

-- Assignment changes must be attributed to the active admin/super-admin in request context.
CREATE OR REPLACE FUNCTION public.validate_judge_category_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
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
          FROM public.users u JOIN public.roles r ON r.role_id = u.role_id
         WHERE u.user_id = NEW.judge_user_id;
        IF NOT FOUND OR v_judge_role <> 'judge' OR NOT v_judge_active THEN
            RAISE EXCEPTION 'category assignment requires an active judge account';
        END IF;

        SELECT r.role_key, u.is_active
          INTO v_actor_role, v_actor_active
          FROM public.users u JOIN public.roles r ON r.role_id = u.role_id
         WHERE u.user_id = NEW.assigned_by_user_id;
        IF NOT FOUND
           OR v_actor_role NOT IN ('admin', 'super_admin')
           OR NOT v_actor_active
           OR public.current_app_user_id() IS DISTINCT FROM NEW.assigned_by_user_id
           OR public.current_app_role() IS DISTINCT FROM v_actor_role THEN
            RAISE EXCEPTION 'category assignment requires an active, correctly identified admin';
        END IF;

        IF NEW.is_active AND NOT EXISTS (
            SELECT 1 FROM public.categories c
             WHERE c.category_id = NEW.category_id AND c.is_active
        ) THEN
            RAISE EXCEPTION 'category assignment requires an active academic category';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

-- A distinct role key, with system-wide application data visibility.
CREATE OR REPLACE VIEW public.judge_project_scope
WITH (security_invoker = TRUE) AS
SELECT jca.category_assignment_id, jca.judge_user_id, jca.category_id, p.project_id
  FROM public.judge_category_assignments jca
  JOIN public.categories c ON c.category_id = jca.category_id AND c.is_active
  JOIN public.projects p ON p.category_id = jca.category_id AND p.is_active
 WHERE jca.is_active
   AND (
       public.current_app_role() IN ('admin', 'super_admin')
       OR (public.current_app_role() = 'judge' AND jca.judge_user_id = public.current_app_user_id())
   );

DROP POLICY IF EXISTS categories_read_scope_policy ON public.categories;
CREATE POLICY categories_read_scope_policy ON public.categories FOR SELECT
USING (public.current_app_role() IN ('admin', 'super_admin')
    OR (public.current_app_role() = 'judge' AND categories.is_active AND EXISTS (
        SELECT 1 FROM public.judge_category_assignments jca
         WHERE jca.category_id = categories.category_id
           AND jca.judge_user_id = public.current_app_user_id() AND jca.is_active
    )));

DROP POLICY IF EXISTS projects_read_scope_policy ON public.projects;
CREATE POLICY projects_read_scope_policy ON public.projects FOR SELECT
USING (public.current_app_role() IN ('admin', 'super_admin')
    OR (public.current_app_role() = 'judge' AND projects.is_active AND EXISTS (
        SELECT 1 FROM public.judge_category_assignments jca
        JOIN public.categories c ON c.category_id = jca.category_id AND c.is_active
         WHERE jca.category_id = projects.category_id
           AND jca.judge_user_id = public.current_app_user_id() AND jca.is_active
    )));

DROP POLICY IF EXISTS project_members_read_scope_policy ON public.project_members;
CREATE POLICY project_members_read_scope_policy ON public.project_members FOR SELECT
USING (public.current_app_role() IN ('admin', 'super_admin')
    OR (public.current_app_role() = 'judge' AND EXISTS (
        SELECT 1 FROM public.projects p WHERE p.project_id = project_members.project_id
    )));

DROP POLICY IF EXISTS judge_category_assignments_select_policy ON public.judge_category_assignments;
CREATE POLICY judge_category_assignments_select_policy ON public.judge_category_assignments FOR SELECT
USING (public.current_app_role() IN ('admin', 'super_admin')
    OR (public.current_app_role() = 'judge' AND judge_user_id = public.current_app_user_id()));
DROP POLICY IF EXISTS judge_category_assignments_owner_read_policy ON public.judge_category_assignments;
CREATE POLICY judge_category_assignments_owner_read_policy ON public.judge_category_assignments FOR SELECT TO techverse_owner
USING (TRUE);
DROP POLICY IF EXISTS judge_category_assignments_admin_insert_policy ON public.judge_category_assignments;
CREATE POLICY judge_category_assignments_admin_insert_policy ON public.judge_category_assignments FOR INSERT
WITH CHECK (public.current_app_role() IN ('admin', 'super_admin'));
DROP POLICY IF EXISTS judge_category_assignments_admin_update_policy ON public.judge_category_assignments;
CREATE POLICY judge_category_assignments_admin_update_policy ON public.judge_category_assignments FOR UPDATE
USING (public.current_app_role() IN ('admin', 'super_admin'))
WITH CHECK (public.current_app_role() IN ('admin', 'super_admin'));

DROP POLICY IF EXISTS evaluations_select_policy ON public.evaluations;
CREATE POLICY evaluations_select_policy ON public.evaluations FOR SELECT
USING (public.current_app_role() IN ('admin', 'super_admin')
    OR (public.current_app_role() = 'judge'
        AND judge_user_id = public.current_app_user_id()
        AND EXISTS (SELECT 1 FROM public.judge_project_scope s
            WHERE s.category_assignment_id = evaluations.category_assignment_id
              AND s.judge_user_id = evaluations.judge_user_id
              AND s.category_id = evaluations.category_id
              AND s.project_id = evaluations.project_id)));
DROP POLICY IF EXISTS evaluations_insert_policy ON public.evaluations;
CREATE POLICY evaluations_insert_policy ON public.evaluations FOR INSERT
WITH CHECK (public.current_app_role() IN ('admin', 'super_admin')
    OR (public.current_app_role() = 'judge'
        AND judge_user_id = public.current_app_user_id()
        AND EXISTS (SELECT 1 FROM public.judge_project_scope s
            WHERE s.category_assignment_id = evaluations.category_assignment_id
              AND s.judge_user_id = evaluations.judge_user_id
              AND s.category_id = evaluations.category_id
              AND s.project_id = evaluations.project_id)));
DROP POLICY IF EXISTS evaluations_update_policy ON public.evaluations;
CREATE POLICY evaluations_update_policy ON public.evaluations FOR UPDATE
USING (public.current_app_role() IN ('admin', 'super_admin')
    OR (public.current_app_role() = 'judge'
        AND judge_user_id = public.current_app_user_id()
        AND EXISTS (SELECT 1 FROM public.judge_project_scope s
            WHERE s.category_assignment_id = evaluations.category_assignment_id
              AND s.judge_user_id = evaluations.judge_user_id
              AND s.category_id = evaluations.category_id
              AND s.project_id = evaluations.project_id)))
WITH CHECK (public.current_app_role() IN ('admin', 'super_admin')
    OR (public.current_app_role() = 'judge'
        AND judge_user_id = public.current_app_user_id()
        AND EXISTS (SELECT 1 FROM public.judge_project_scope s
            WHERE s.category_assignment_id = evaluations.category_assignment_id
              AND s.judge_user_id = evaluations.judge_user_id
              AND s.category_id = evaluations.category_id
              AND s.project_id = evaluations.project_id)));

-- Support both admin tiers in database-enforced reopening and score-correction audits.
CREATE OR REPLACE FUNCTION public.guard_evaluation_definition()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE v_actor UUID; v_reason TEXT; v_actor_role TEXT;
BEGIN
    IF NEW.evaluation_id IS DISTINCT FROM OLD.evaluation_id
       OR NEW.category_assignment_id IS DISTINCT FROM OLD.category_assignment_id
       OR NEW.judge_user_id IS DISTINCT FROM OLD.judge_user_id
       OR NEW.project_id IS DISTINCT FROM OLD.project_id
       OR NEW.category_id IS DISTINCT FROM OLD.category_id
       OR NEW.rubric_id IS DISTINCT FROM OLD.rubric_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'evaluation identity fields are immutable';
    END IF;
    IF OLD.status = 'submitted' AND NEW.status = 'draft' THEN
        v_actor := public.current_app_user_id();
        v_actor_role := public.current_app_role();
        v_reason := NULLIF(pg_catalog.btrim(pg_catalog.current_setting('app.audit_reason', TRUE)), '');
        IF v_actor_role NOT IN ('admin', 'super_admin') OR v_actor IS NULL OR v_reason IS NULL
           OR NOT EXISTS (SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id=u.role_id
                           WHERE u.user_id=v_actor AND u.is_active AND r.role_key=v_actor_role) THEN
            RAISE EXCEPTION 'reopening a submitted evaluation requires an active admin and a reason';
        END IF;
        INSERT INTO public.audit_log_entries(actor_user_id, action_key, target_type, target_id, reason, before_data, after_data)
        VALUES (v_actor, 'evaluation.reopened', 'evaluation', OLD.evaluation_id, v_reason,
                pg_catalog.jsonb_build_object('status', OLD.status, 'submitted_at', OLD.submitted_at),
                pg_catalog.jsonb_build_object('status', NEW.status, 'submitted_at', NEW.submitted_at));
    ELSIF OLD.status = 'submitted' AND NEW.status = 'submitted'
          AND NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
        RAISE EXCEPTION 'submitted_at is immutable unless an admin reopens the evaluation';
    END IF;
    NEW.updated_at := CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_evaluation_score()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_eval UUID; v_rubric UUID; v_criterion UUID; v_status TEXT;
    v_max SMALLINT; v_actor UUID; v_actor_role TEXT; v_reason TEXT;
BEGIN
    IF TG_OP = 'UPDATE' AND (NEW.evaluation_id IS DISTINCT FROM OLD.evaluation_id
       OR NEW.rubric_id IS DISTINCT FROM OLD.rubric_id
       OR NEW.criterion_id IS DISTINCT FROM OLD.criterion_id) THEN
        RAISE EXCEPTION 'evaluation score identity fields cannot be changed';
    END IF;
    IF TG_OP = 'DELETE' THEN
        v_eval := OLD.evaluation_id; v_rubric := OLD.rubric_id; v_criterion := OLD.criterion_id;
    ELSE
        v_eval := NEW.evaluation_id; v_rubric := NEW.rubric_id; v_criterion := NEW.criterion_id;
    END IF;
    -- Serializes score writes against a judge-wide submit operation that locks evaluations.
    SELECT e.status INTO v_status FROM public.evaluations e
     WHERE e.evaluation_id = v_eval FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'evaluation does not exist'; END IF;
    IF TG_OP <> 'DELETE' THEN
        SELECT c.max_score INTO v_max FROM public.rubric_criteria c
         WHERE c.rubric_id = v_rubric AND c.criterion_id = v_criterion;
        IF NOT FOUND OR NEW.score > v_max THEN RAISE EXCEPTION 'score exceeds criterion maximum'; END IF;
    END IF;
    IF TG_OP = 'UPDATE' AND NEW.score IS NOT DISTINCT FROM OLD.score THEN RETURN NEW; END IF;
    IF v_status = 'submitted' THEN
        IF TG_OP = 'UPDATE' AND NEW.score IS DISTINCT FROM OLD.score THEN
            v_actor := public.current_app_user_id(); v_actor_role := public.current_app_role();
            v_reason := NULLIF(pg_catalog.btrim(pg_catalog.current_setting('app.audit_reason', TRUE)), '');
            IF v_actor_role NOT IN ('admin', 'super_admin') OR v_actor IS NULL OR v_reason IS NULL
               OR NOT EXISTS (SELECT 1 FROM public.users u JOIN public.roles r ON r.role_id=u.role_id
                               WHERE u.user_id=v_actor AND u.is_active AND r.role_key=v_actor_role) THEN
                RAISE EXCEPTION 'changing a submitted score requires an active admin and a reason';
            END IF;
            INSERT INTO public.audit_log_entries(actor_user_id, action_key, target_type, target_id, reason, before_data, after_data)
            VALUES (v_actor, 'evaluation.admin_score_corrected', 'evaluation', v_eval, v_reason,
                    pg_catalog.jsonb_build_object('rubric_id',v_rubric,'criterion_id',v_criterion,'score',OLD.score),
                    pg_catalog.jsonb_build_object('rubric_id',v_rubric,'criterion_id',v_criterion,'score',NEW.score));
            RETURN NEW;
        END IF;
        RAISE EXCEPTION 'submitted scores cannot be inserted or deleted';
    END IF;
    IF v_status <> 'draft' THEN RAISE EXCEPTION 'scores can only change on drafts'; END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.guard_user_password_change()
RETURNS TRIGGER LANGUAGE plpgsql
AS $$
DECLARE v_role_key TEXT;
BEGIN
    IF NEW.password_hash IS NOT DISTINCT FROM OLD.password_hash THEN
        RAISE EXCEPTION 'password update must provide a new Argon2id hash';
    END IF;
    SELECT r.role_key INTO v_role_key FROM public.roles r WHERE r.role_id = OLD.role_id;
    IF NOT OLD.is_active OR v_role_key IS NULL
       OR v_role_key NOT IN ('judge', 'admin', 'super_admin')
       OR public.current_app_user_id() IS DISTINCT FROM OLD.user_id
       OR public.current_app_role() IS DISTINCT FROM v_role_key THEN
        RAISE EXCEPTION 'password changes are limited to the active authenticated user';
    END IF;
    NEW.must_change_password := FALSE;
    NEW.password_changed_at := CURRENT_TIMESTAMP;
    NEW.updated_at := CURRENT_TIMESTAMP;
    UPDATE public.user_sessions
       SET revoked_at=COALESCE(revoked_at,CURRENT_TIMESTAMP)
     WHERE user_id=OLD.user_id AND revoked_at IS NULL;
    RETURN NEW;
END;
$$;

DROP POLICY IF EXISTS audit_log_admin_read_policy ON public.audit_log_entries;
CREATE POLICY audit_log_admin_read_policy ON public.audit_log_entries FOR SELECT
USING (public.current_app_role() IN ('admin', 'super_admin'));
DROP POLICY IF EXISTS audit_log_actor_insert_policy ON public.audit_log_entries;
CREATE POLICY audit_log_actor_insert_policy ON public.audit_log_entries FOR INSERT
WITH CHECK (
    actor_user_id = public.current_app_user_id()
    AND public.current_app_role() IN ('judge', 'admin', 'super_admin')
    AND pg_catalog.lower(pg_catalog.btrim(action_key)) NOT IN
        ('evaluation.reopened', 'evaluation.admin_score_corrected', 'evaluation_set.reopened',
         'evaluation_set.submitted', 'project.participation_changed', 'user.account_created',
         'user.role_changed', 'user.status_changed')
);

ALTER TABLE public.audit_log_entries DROP CONSTRAINT IF EXISTS audit_reason_for_corrections_check;
ALTER TABLE public.audit_log_entries ADD CONSTRAINT audit_reason_for_corrections_check CHECK (
    (
        action_key NOT IN ('evaluation.reopened', 'evaluation.admin_score_corrected', 'evaluation_set.reopened',
                           'user.account_created', 'user.role_changed', 'user.status_changed')
        AND NOT (action_key = 'project.participation_changed'
                 AND after_data->>'status' IN ('not_exhibited', 'withdrawn'))
    ) OR NULLIF(BTRIM(reason), '') IS NOT NULL
);

COMMIT;
