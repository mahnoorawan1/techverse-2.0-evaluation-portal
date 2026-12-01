-- TechVerse 2.0 single-event evaluation portal schema.
-- IDs are supplied by the application as UUIDs; no extension is required.
-- This migration inserts only the static role keys, not event/user records.

BEGIN;

CREATE TABLE public.roles (
    role_id SMALLINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    role_key TEXT NOT NULL UNIQUE,
    CONSTRAINT roles_role_key_check CHECK (role_key IN ('judge', 'admin'))
);

INSERT INTO public.roles (role_key)
VALUES ('judge'), ('admin')
ON CONFLICT (role_key) DO NOTHING;

CREATE TABLE public.users (
    user_id UUID PRIMARY KEY,
    role_id SMALLINT NOT NULL REFERENCES public.roles(role_id) ON DELETE RESTRICT,
    login_id TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    password_changed_at TIMESTAMPTZ,
    CONSTRAINT users_login_id_check CHECK (
        login_id = BTRIM(login_id)
        AND CHAR_LENGTH(login_id) BETWEEN 1 AND 80
    ),
    CONSTRAINT users_display_name_check CHECK (BTRIM(display_name) <> ''),
    CONSTRAINT users_argon2id_hash_check CHECK (password_hash LIKE '$argon2id$%')
);

CREATE UNIQUE INDEX users_login_id_ci_uq
    ON public.users (LOWER(BTRIM(login_id)));

CREATE INDEX users_role_active_idx
    ON public.users (role_id, is_active);

CREATE TABLE public.user_sessions (
    session_id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE CASCADE,
    token_hash BYTEA NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at TIMESTAMPTZ NOT NULL,
    last_seen_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    CONSTRAINT user_sessions_token_hash_length_check CHECK (OCTET_LENGTH(token_hash) = 32),
    CONSTRAINT user_sessions_expiry_check CHECK (expires_at > created_at),
    CONSTRAINT user_sessions_revoked_at_check CHECK (revoked_at IS NULL OR revoked_at >= created_at)
);

CREATE INDEX user_sessions_active_by_user_expiry_idx
    ON public.user_sessions (user_id, expires_at)
    WHERE revoked_at IS NULL;

CREATE INDEX user_sessions_user_id_fk_idx
    ON public.user_sessions (user_id);

CREATE TABLE public.categories (
    category_id UUID PRIMARY KEY,
    category_key TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT categories_key_format_check CHECK (category_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
    CONSTRAINT categories_exclude_pubg_check CHECK (category_key NOT LIKE 'pubg%'),
    CONSTRAINT categories_display_name_check CHECK (BTRIM(display_name) <> '')
);

CREATE UNIQUE INDEX categories_display_name_ci_uq
    ON public.categories (LOWER(BTRIM(display_name)));

CREATE TABLE public.projects (
    project_id UUID PRIMARY KEY,
    category_id UUID NOT NULL REFERENCES public.categories(category_id) ON DELETE RESTRICT,
    project_name TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT projects_name_check CHECK (BTRIM(project_name) <> ''),
    CONSTRAINT projects_id_category_uq UNIQUE (project_id, category_id)
);

CREATE UNIQUE INDEX projects_active_name_ci_uq
    ON public.projects (category_id, LOWER(BTRIM(project_name)))
    WHERE is_active;

CREATE INDEX projects_category_active_idx
    ON public.projects (category_id, project_name)
    WHERE is_active;

CREATE INDEX projects_category_id_fk_idx
    ON public.projects (category_id);

CREATE TABLE public.project_members (
    member_id UUID PRIMARY KEY,
    project_id UUID NOT NULL REFERENCES public.projects(project_id) ON DELETE RESTRICT,
    member_name TEXT NOT NULL,
    roll_number TEXT,
    member_order SMALLINT NOT NULL,
    CONSTRAINT project_members_name_check CHECK (BTRIM(member_name) <> ''),
    CONSTRAINT project_members_order_check CHECK (member_order > 0),
    CONSTRAINT project_members_project_order_uq UNIQUE (project_id, member_order)
);

CREATE UNIQUE INDEX project_members_roll_number_ci_uq
    ON public.project_members (project_id, LOWER(BTRIM(roll_number)))
    WHERE roll_number IS NOT NULL AND BTRIM(roll_number) <> '';

CREATE TABLE public.judge_category_assignments (
    category_assignment_id UUID PRIMARY KEY,
    judge_user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
    category_id UUID NOT NULL REFERENCES public.categories(category_id) ON DELETE RESTRICT,
    assigned_by_user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT judge_category_assignment_once_uq UNIQUE (judge_user_id, category_id),
    CONSTRAINT judge_category_assignment_ref_uq UNIQUE (category_assignment_id, judge_user_id, category_id)
);

CREATE INDEX judge_category_assignments_active_judge_idx
    ON public.judge_category_assignments (judge_user_id, category_id)
    WHERE is_active;

CREATE INDEX judge_category_assignments_category_fk_idx
    ON public.judge_category_assignments (category_id);

CREATE INDEX judge_category_assignments_assigned_by_idx
    ON public.judge_category_assignments (assigned_by_user_id);

CREATE TABLE public.rubrics (
    rubric_id UUID PRIMARY KEY,
    category_id UUID NOT NULL REFERENCES public.categories(category_id) ON DELETE RESTRICT,
    version_no INTEGER NOT NULL,
    rubric_name TEXT NOT NULL,
    max_score SMALLINT NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    created_by_user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    published_at TIMESTAMPTZ,
    CONSTRAINT rubrics_version_check CHECK (version_no > 0),
    CONSTRAINT rubrics_name_check CHECK (BTRIM(rubric_name) <> ''),
    CONSTRAINT rubrics_max_score_check CHECK (max_score > 0),
    CONSTRAINT rubrics_status_check CHECK (status IN ('draft', 'published', 'retired')),
    CONSTRAINT rubrics_publication_time_check CHECK (
        (status = 'draft' AND published_at IS NULL)
        OR (status IN ('published', 'retired') AND published_at IS NOT NULL)
    ),
    CONSTRAINT rubrics_category_version_uq UNIQUE (category_id, version_no),
    CONSTRAINT rubrics_id_category_uq UNIQUE (rubric_id, category_id)
);

CREATE INDEX rubrics_category_status_idx
    ON public.rubrics (category_id, status, version_no DESC);

CREATE INDEX rubrics_created_by_user_idx
    ON public.rubrics (created_by_user_id);

CREATE TABLE public.rubric_criteria (
    criterion_id UUID PRIMARY KEY,
    rubric_id UUID NOT NULL REFERENCES public.rubrics(rubric_id) ON DELETE RESTRICT,
    sort_order SMALLINT NOT NULL,
    criterion_name TEXT NOT NULL,
    max_score SMALLINT NOT NULL,
    CONSTRAINT rubric_criteria_order_check CHECK (sort_order > 0),
    CONSTRAINT rubric_criteria_name_check CHECK (BTRIM(criterion_name) <> ''),
    CONSTRAINT rubric_criteria_max_score_check CHECK (max_score > 0),
    CONSTRAINT rubric_criteria_order_uq UNIQUE (rubric_id, sort_order),
    CONSTRAINT rubric_criteria_id_rubric_uq UNIQUE (rubric_id, criterion_id)
);

CREATE UNIQUE INDEX rubric_criteria_name_ci_uq
    ON public.rubric_criteria (rubric_id, LOWER(BTRIM(criterion_name)));

CREATE TABLE public.rubric_levels (
    level_id UUID PRIMARY KEY,
    rubric_id UUID NOT NULL,
    criterion_id UUID NOT NULL,
    level_key TEXT NOT NULL,
    level_name TEXT NOT NULL,
    sort_order SMALLINT NOT NULL,
    min_score SMALLINT NOT NULL,
    max_score SMALLINT NOT NULL,
    description TEXT NOT NULL,
    CONSTRAINT rubric_levels_key_check CHECK (BTRIM(level_key) <> ''),
    CONSTRAINT rubric_levels_name_check CHECK (BTRIM(level_name) <> ''),
    CONSTRAINT rubric_levels_description_check CHECK (BTRIM(description) <> ''),
    CONSTRAINT rubric_levels_order_check CHECK (sort_order > 0),
    CONSTRAINT rubric_levels_score_range_check CHECK (min_score >= 0 AND max_score >= min_score),
    CONSTRAINT rubric_levels_key_uq UNIQUE (criterion_id, level_key),
    CONSTRAINT rubric_levels_order_uq UNIQUE (criterion_id, sort_order),
    CONSTRAINT rubric_levels_rubric_criterion_order_uq UNIQUE (rubric_id, criterion_id, sort_order),
    CONSTRAINT rubric_levels_criterion_fk
        FOREIGN KEY (rubric_id, criterion_id)
        REFERENCES public.rubric_criteria(rubric_id, criterion_id)
        ON DELETE RESTRICT
);

CREATE INDEX rubric_levels_criterion_order_idx
    ON public.rubric_levels (rubric_id, criterion_id, sort_order);

CREATE TABLE public.evaluations (
    evaluation_id UUID PRIMARY KEY,
    category_assignment_id UUID NOT NULL,
    judge_user_id UUID NOT NULL REFERENCES public.users(user_id) ON DELETE RESTRICT,
    project_id UUID NOT NULL,
    category_id UUID NOT NULL,
    rubric_id UUID NOT NULL,
    status TEXT NOT NULL DEFAULT 'draft',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    submitted_at TIMESTAMPTZ,
    CONSTRAINT evaluations_status_check CHECK (status IN ('draft', 'submitted')),
    CONSTRAINT evaluations_submitted_at_check CHECK (
        (status = 'submitted' AND submitted_at IS NOT NULL)
        OR (status = 'draft' AND submitted_at IS NULL)
    ),
    CONSTRAINT evaluations_judge_project_uq UNIQUE (judge_user_id, project_id),
    CONSTRAINT evaluations_id_rubric_uq UNIQUE (evaluation_id, rubric_id),
    CONSTRAINT evaluations_category_assignment_fk
        FOREIGN KEY (category_assignment_id, judge_user_id, category_id)
        REFERENCES public.judge_category_assignments(category_assignment_id, judge_user_id, category_id)
        ON DELETE RESTRICT,
    CONSTRAINT evaluations_project_category_fk
        FOREIGN KEY (project_id, category_id)
        REFERENCES public.projects(project_id, category_id)
        ON DELETE RESTRICT,
    CONSTRAINT evaluations_rubric_category_fk
        FOREIGN KEY (rubric_id, category_id)
        REFERENCES public.rubrics(rubric_id, category_id)
        ON DELETE RESTRICT
);

CREATE INDEX evaluations_judge_status_idx
    ON public.evaluations (judge_user_id, status, updated_at DESC);

CREATE INDEX evaluations_category_assignment_idx
    ON public.evaluations (category_assignment_id);

CREATE INDEX evaluations_project_status_idx
    ON public.evaluations (project_id, status, updated_at DESC);

CREATE INDEX evaluations_rubric_idx
    ON public.evaluations (rubric_id, status);

CREATE TABLE public.evaluation_scores (
    evaluation_id UUID NOT NULL,
    rubric_id UUID NOT NULL,
    criterion_id UUID NOT NULL,
    score SMALLINT NOT NULL,
    CONSTRAINT evaluation_scores_pk PRIMARY KEY (evaluation_id, criterion_id),
    CONSTRAINT evaluation_scores_nonnegative_check CHECK (score >= 0),
    CONSTRAINT evaluation_scores_evaluation_rubric_fk
        FOREIGN KEY (evaluation_id, rubric_id)
        REFERENCES public.evaluations(evaluation_id, rubric_id)
        ON DELETE RESTRICT,
    CONSTRAINT evaluation_scores_rubric_criterion_fk
        FOREIGN KEY (rubric_id, criterion_id)
        REFERENCES public.rubric_criteria(rubric_id, criterion_id)
        ON DELETE RESTRICT
);

CREATE INDEX evaluation_scores_rubric_criterion_idx
    ON public.evaluation_scores (rubric_id, criterion_id);

CREATE TABLE public.audit_log_entries (
    audit_log_id UUID PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
    actor_user_id UUID REFERENCES public.users(user_id) ON DELETE SET NULL,
    action_key TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id UUID,
    reason TEXT,
    before_data JSONB,
    after_data JSONB,
    request_id UUID,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT audit_action_key_check CHECK (BTRIM(action_key) <> ''),
    CONSTRAINT audit_target_type_check CHECK (BTRIM(target_type) <> ''),
    CONSTRAINT audit_reason_for_corrections_check CHECK (
        action_key NOT IN ('evaluation.reopened', 'evaluation.admin_score_corrected')
        OR NULLIF(BTRIM(reason), '') IS NOT NULL
    )
);

CREATE INDEX audit_log_entries_time_idx
    ON public.audit_log_entries (occurred_at DESC);

CREATE INDEX audit_log_entries_actor_time_idx
    ON public.audit_log_entries (actor_user_id, occurred_at DESC);

CREATE INDEX audit_log_entries_target_idx
    ON public.audit_log_entries (target_type, target_id, occurred_at DESC);

CREATE OR REPLACE FUNCTION public.validate_judge_category_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_role_key TEXT;
    v_is_active BOOLEAN;
BEGIN
    IF TG_OP = 'INSERT' OR NEW.is_active THEN
        SELECT r.role_key, u.is_active
          INTO v_role_key, v_is_active
          FROM public.users AS u
          JOIN public.roles AS r ON r.role_id = u.role_id
         WHERE u.user_id = NEW.judge_user_id;

        IF NOT FOUND OR v_role_key <> 'judge' OR (NEW.is_active AND NOT v_is_active) THEN
            RAISE EXCEPTION 'category assignment requires an active judge account';
        END IF;

        SELECT r.role_key, u.is_active
          INTO v_role_key, v_is_active
          FROM public.users AS u
          JOIN public.roles AS r ON r.role_id = u.role_id
         WHERE u.user_id = NEW.assigned_by_user_id;

        IF NOT FOUND OR v_role_key <> 'admin' OR NOT v_is_active THEN
            RAISE EXCEPTION 'category assignment must be made by an active admin';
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

CREATE TRIGGER judge_category_assignments_validate_trg
BEFORE INSERT OR UPDATE ON public.judge_category_assignments
FOR EACH ROW EXECUTE FUNCTION public.validate_judge_category_assignment();

CREATE OR REPLACE FUNCTION public.guard_assignment_identity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF (TO_JSONB(NEW) - 'is_active') IS DISTINCT FROM (TO_JSONB(OLD) - 'is_active') THEN
        RAISE EXCEPTION 'assignment identity is immutable; deactivate and audit assignment changes';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER judge_category_assignment_identity_trg
BEFORE UPDATE ON public.judge_category_assignments
FOR EACH ROW EXECUTE FUNCTION public.guard_assignment_identity();


CREATE OR REPLACE FUNCTION public.guard_rubric_definition()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_criterion_count INTEGER;
    v_criteria_total INTEGER;
    v_criterion RECORD;
    v_level_count INTEGER;
    v_level_min INTEGER;
    v_level_max INTEGER;
BEGIN
    IF TG_OP = 'INSERT' THEN
        IF NEW.status <> 'draft' OR NEW.published_at IS NOT NULL THEN
            RAISE EXCEPTION 'new rubrics must start as unpublished drafts';
        END IF;
        RETURN NEW;
    END IF;

    IF OLD.status <> 'draft' THEN
        IF NEW.category_id IS DISTINCT FROM OLD.category_id
           OR NEW.version_no IS DISTINCT FROM OLD.version_no
           OR NEW.rubric_name IS DISTINCT FROM OLD.rubric_name
           OR NEW.max_score IS DISTINCT FROM OLD.max_score
           OR NEW.created_by_user_id IS DISTINCT FROM OLD.created_by_user_id
           OR NEW.created_at IS DISTINCT FROM OLD.created_at
           OR NEW.published_at IS DISTINCT FROM OLD.published_at THEN
            RAISE EXCEPTION 'published rubric versions are immutable; create a new version';
        END IF;
        IF OLD.status = 'published' AND NEW.status NOT IN ('published', 'retired') THEN
            RAISE EXCEPTION 'a published rubric cannot return to draft';
        END IF;
        IF OLD.status = 'retired' AND NEW.status <> 'retired' THEN
            RAISE EXCEPTION 'a retired rubric cannot be reactivated';
        END IF;
        RETURN NEW;
    END IF;

    IF NEW.status = 'retired' THEN
        RAISE EXCEPTION 'a draft rubric must be published before retirement';
    ELSIF NEW.status = 'draft' THEN
        NEW.published_at := NULL;
        RETURN NEW;
    END IF;

    SELECT COUNT(*), COALESCE(SUM(max_score), 0)
      INTO v_criterion_count, v_criteria_total
      FROM public.rubric_criteria
     WHERE rubric_id = NEW.rubric_id;

    IF v_criterion_count = 0 OR v_criteria_total <> NEW.max_score THEN
        RAISE EXCEPTION 'rubric criteria must sum to the rubric maximum before publication';
    END IF;

    FOR v_criterion IN
        SELECT criterion_id, max_score
          FROM public.rubric_criteria
         WHERE rubric_id = NEW.rubric_id
    LOOP
        SELECT COUNT(*), MIN(min_score), MAX(max_score)
          INTO v_level_count, v_level_min, v_level_max
          FROM public.rubric_levels
         WHERE rubric_id = NEW.rubric_id
           AND criterion_id = v_criterion.criterion_id;

        IF v_level_count <> 4 OR v_level_min <> 0 OR v_level_max <> v_criterion.max_score THEN
            RAISE EXCEPTION 'each criterion needs four score bands covering zero through its maximum';
        END IF;

        IF EXISTS (
            SELECT 1
              FROM (
                  SELECT min_score,
                         LAG(max_score) OVER (ORDER BY sort_order) AS previous_max
                    FROM public.rubric_levels
                   WHERE rubric_id = NEW.rubric_id
                     AND criterion_id = v_criterion.criterion_id
              ) AS ordered_levels
             WHERE previous_max IS NOT NULL
               AND min_score <> previous_max + 1
        ) THEN
            RAISE EXCEPTION 'rubric score bands must be contiguous and non-overlapping';
        END IF;
    END LOOP;

    NEW.published_at := COALESCE(NEW.published_at, CURRENT_TIMESTAMP);
    RETURN NEW;
END;
$$;

CREATE TRIGGER rubrics_guard_definition_trg
BEFORE INSERT OR UPDATE ON public.rubrics
FOR EACH ROW EXECUTE FUNCTION public.guard_rubric_definition();

CREATE OR REPLACE FUNCTION public.guard_rubric_child_edit()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_rubric_id UUID;
    v_status TEXT;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_rubric_id := OLD.rubric_id;
    ELSE
        v_rubric_id := NEW.rubric_id;
    END IF;

    SELECT status INTO v_status
      FROM public.rubrics
     WHERE rubric_id = v_rubric_id;

    IF NOT FOUND OR v_status <> 'draft' THEN
        RAISE EXCEPTION 'rubric criteria and levels can only change while the rubric is a draft';
    END IF;

    IF TG_OP = 'UPDATE' AND OLD.rubric_id IS DISTINCT FROM NEW.rubric_id THEN
        SELECT status INTO v_status
          FROM public.rubrics
         WHERE rubric_id = OLD.rubric_id;
        IF NOT FOUND OR v_status <> 'draft' THEN
            RAISE EXCEPTION 'published rubric criteria and levels cannot be moved';
        END IF;
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER rubric_criteria_draft_only_trg
BEFORE INSERT OR UPDATE OR DELETE ON public.rubric_criteria
FOR EACH ROW EXECUTE FUNCTION public.guard_rubric_child_edit();

CREATE TRIGGER rubric_levels_draft_only_trg
BEFORE INSERT OR UPDATE OR DELETE ON public.rubric_levels
FOR EACH ROW EXECUTE FUNCTION public.guard_rubric_child_edit();

CREATE OR REPLACE FUNCTION public.validate_evaluation_assignment()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_assignment_active BOOLEAN;
    v_project_active BOOLEAN;
    v_category_active BOOLEAN;
    v_judge_active BOOLEAN;
    v_rubric_status TEXT;
BEGIN
    IF NEW.status <> 'draft' OR NEW.submitted_at IS NOT NULL THEN
        RAISE EXCEPTION 'evaluations must be created as drafts';
    END IF;

    SELECT jca.is_active, p.is_active, c.is_active, u.is_active
      INTO v_assignment_active, v_project_active, v_category_active, v_judge_active
      FROM public.judge_category_assignments jca
      JOIN public.projects p ON p.project_id = NEW.project_id AND p.category_id = NEW.category_id
      JOIN public.categories c ON c.category_id = NEW.category_id
      JOIN public.users u ON u.user_id = NEW.judge_user_id
     WHERE jca.category_assignment_id = NEW.category_assignment_id
       AND jca.judge_user_id = NEW.judge_user_id
       AND jca.category_id = NEW.category_id;

    IF NOT FOUND OR NOT v_assignment_active OR NOT v_project_active
       OR NOT v_category_active OR NOT v_judge_active THEN
        RAISE EXCEPTION 'evaluation requires an active judge, category assignment, category, and project';
    END IF;

    SELECT status INTO v_rubric_status
      FROM public.rubrics
     WHERE rubric_id = NEW.rubric_id AND category_id = NEW.category_id;

    IF NOT FOUND OR v_rubric_status <> 'published' THEN
        RAISE EXCEPTION 'evaluation requires a published rubric for the project category';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER evaluations_validate_assignment_trg
BEFORE INSERT ON public.evaluations
FOR EACH ROW EXECUTE FUNCTION public.validate_evaluation_assignment();

CREATE OR REPLACE FUNCTION public.guard_evaluation_definition()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_actor_user_id UUID;
    v_reason TEXT;
BEGIN
    IF NEW.evaluation_id IS DISTINCT FROM OLD.evaluation_id
       OR NEW.category_assignment_id IS DISTINCT FROM OLD.category_assignment_id
       OR NEW.judge_user_id IS DISTINCT FROM OLD.judge_user_id
       OR NEW.project_id IS DISTINCT FROM OLD.project_id
       OR NEW.category_id IS DISTINCT FROM OLD.category_id
       OR NEW.rubric_id IS DISTINCT FROM OLD.rubric_id
       OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
        RAISE EXCEPTION 'evaluation judge, assignment, project, category, and rubric are immutable';
    END IF;

    IF OLD.status = 'submitted' AND NEW.status = 'draft' THEN
        v_actor_user_id := public.current_app_user_id();
        v_reason := NULLIF(pg_catalog.BTRIM(pg_catalog.current_setting('app.audit_reason', TRUE)), '');

        IF public.current_app_role() IS DISTINCT FROM 'admin'
           OR v_actor_user_id IS NULL
           OR v_reason IS NULL
           OR NOT EXISTS (
               SELECT 1
                 FROM public.users u
                 JOIN public.roles r ON r.role_id = u.role_id
                WHERE u.user_id = v_actor_user_id
                  AND u.is_active
                  AND r.role_key = 'admin'
           ) THEN
            RAISE EXCEPTION 'reopening a submitted evaluation requires an active admin and a non-empty audit reason';
        END IF;

        INSERT INTO public.audit_log_entries (
            actor_user_id, action_key, target_type, target_id, reason, before_data, after_data
        ) VALUES (
            v_actor_user_id,
            'evaluation.reopened',
            'evaluation',
            OLD.evaluation_id,
            v_reason,
            pg_catalog.jsonb_build_object('status', OLD.status, 'submitted_at', OLD.submitted_at),
            pg_catalog.jsonb_build_object('status', NEW.status, 'submitted_at', NEW.submitted_at)
        );
    ELSIF OLD.status = 'submitted' AND NEW.status = 'submitted'
          AND NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
        RAISE EXCEPTION 'submitted_at is immutable unless an admin reopens the evaluation';
    END IF;

    NEW.updated_at := CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;

CREATE TRIGGER evaluations_definition_immutable_trg
BEFORE UPDATE ON public.evaluations
FOR EACH ROW EXECUTE FUNCTION public.guard_evaluation_definition();

CREATE OR REPLACE FUNCTION public.guard_evaluation_score()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, pg_temp
AS $$
DECLARE
    v_evaluation_id UUID;
    v_rubric_id UUID;
    v_criterion_id UUID;
    v_status TEXT;
    v_criterion_max SMALLINT;
    v_actor_user_id UUID;
    v_reason TEXT;
BEGIN
    IF TG_OP = 'UPDATE' AND (
        NEW.evaluation_id IS DISTINCT FROM OLD.evaluation_id
        OR NEW.rubric_id IS DISTINCT FROM OLD.rubric_id
        OR NEW.criterion_id IS DISTINCT FROM OLD.criterion_id
    ) THEN
        RAISE EXCEPTION 'evaluation score identity fields cannot be changed';
    END IF;

    IF TG_OP = 'DELETE' THEN
        v_evaluation_id := OLD.evaluation_id;
        v_rubric_id := OLD.rubric_id;
        v_criterion_id := OLD.criterion_id;
    ELSE
        v_evaluation_id := NEW.evaluation_id;
        v_rubric_id := NEW.rubric_id;
        v_criterion_id := NEW.criterion_id;
    END IF;

    SELECT e.status INTO v_status
      FROM public.evaluations e
     WHERE e.evaluation_id = v_evaluation_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'evaluation does not exist';
    END IF;

    IF TG_OP <> 'DELETE' THEN
        SELECT rc.max_score INTO v_criterion_max
          FROM public.rubric_criteria rc
         WHERE rc.rubric_id = v_rubric_id
           AND rc.criterion_id = v_criterion_id;

        IF NOT FOUND OR NEW.score > v_criterion_max THEN
            RAISE EXCEPTION 'score exceeds the criterion maximum';
        END IF;
    END IF;

    IF TG_OP = 'UPDATE' AND NEW.score IS NOT DISTINCT FROM OLD.score THEN
        RETURN NEW;
    END IF;

    IF v_status = 'submitted' THEN
        IF TG_OP = 'UPDATE' AND NEW.score IS DISTINCT FROM OLD.score THEN
            v_actor_user_id := public.current_app_user_id();
            v_reason := NULLIF(pg_catalog.BTRIM(pg_catalog.current_setting('app.audit_reason', TRUE)), '');

            IF public.current_app_role() IS DISTINCT FROM 'admin'
               OR v_actor_user_id IS NULL
               OR v_reason IS NULL
               OR NOT EXISTS (
                   SELECT 1
                     FROM public.users u
                     JOIN public.roles r ON r.role_id = u.role_id
                    WHERE u.user_id = v_actor_user_id
                      AND u.is_active
                      AND r.role_key = 'admin'
               ) THEN
                RAISE EXCEPTION 'changing a submitted score requires an active admin and a non-empty audit reason';
            END IF;

            INSERT INTO public.audit_log_entries (
                actor_user_id, action_key, target_type, target_id, reason, before_data, after_data
            ) VALUES (
                v_actor_user_id,
                'evaluation.admin_score_corrected',
                'evaluation',
                v_evaluation_id,
                v_reason,
                pg_catalog.jsonb_build_object('rubric_id', v_rubric_id, 'criterion_id', v_criterion_id, 'score', OLD.score),
                pg_catalog.jsonb_build_object('rubric_id', v_rubric_id, 'criterion_id', v_criterion_id, 'score', NEW.score)
            );
            RETURN NEW;
        END IF;

        RAISE EXCEPTION 'submitted scores cannot be inserted or deleted; changed submitted scores require an audited admin correction';
    END IF;

    IF v_status <> 'draft' THEN
        RAISE EXCEPTION 'scores can only be changed while an evaluation is a draft';
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER evaluation_scores_guard_trg
BEFORE INSERT OR UPDATE OR DELETE ON public.evaluation_scores
FOR EACH ROW EXECUTE FUNCTION public.guard_evaluation_score();

CREATE OR REPLACE FUNCTION public.validate_evaluation_submission()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_criterion_count INTEGER;
    v_score_count INTEGER;
BEGIN
    IF NEW.status = 'submitted' AND OLD.status IS DISTINCT FROM 'submitted' THEN
        SELECT COUNT(*) INTO v_criterion_count
          FROM public.rubric_criteria
         WHERE rubric_id = NEW.rubric_id;

        SELECT COUNT(*) INTO v_score_count
          FROM public.evaluation_scores
         WHERE evaluation_id = NEW.evaluation_id
           AND rubric_id = NEW.rubric_id;

        IF v_criterion_count = 0 OR v_score_count <> v_criterion_count THEN
            RAISE EXCEPTION 'all rubric criteria must have one score before submission';
        END IF;
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER evaluations_validate_submission_trg
BEFORE UPDATE ON public.evaluations
FOR EACH ROW EXECUTE FUNCTION public.validate_evaluation_submission();

-- The backend sets these transaction-locally after validating a server-side session.
-- Never expose this database login or a direct SQL connection to browser clients.
CREATE OR REPLACE FUNCTION public.current_app_user_id()
RETURNS UUID
LANGUAGE SQL
STABLE
AS $$
    SELECT NULLIF(current_setting('app.user_id', TRUE), '')::UUID
$$;

CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS TEXT
LANGUAGE SQL
STABLE
AS $$
    SELECT NULLIF(current_setting('app.role', TRUE), '')
$$;

-- Scope is derived from category assignments and active academic projects;
-- the view never stores or requires manually entered judge/project pairs.
CREATE OR REPLACE FUNCTION public.guard_user_password_change()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_role_key TEXT;
BEGIN
    IF NEW.password_hash IS NOT DISTINCT FROM OLD.password_hash THEN
        RAISE EXCEPTION 'password update must provide a new Argon2id hash';
    END IF;

    SELECT r.role_key INTO v_role_key
      FROM public.roles r
     WHERE r.role_id = OLD.role_id;

    IF NOT OLD.is_active
       OR v_role_key IS NULL
       OR v_role_key NOT IN ('judge', 'admin')
       OR public.current_app_user_id() IS DISTINCT FROM OLD.user_id
       OR public.current_app_role() IS DISTINCT FROM v_role_key THEN
        RAISE EXCEPTION 'password changes are limited to the active authenticated user';
    END IF;

    NEW.must_change_password := FALSE;
    NEW.password_changed_at := CURRENT_TIMESTAMP;
    NEW.updated_at := CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;

CREATE TRIGGER users_password_self_change_trg
BEFORE UPDATE OF password_hash ON public.users
FOR EACH ROW EXECUTE FUNCTION public.guard_user_password_change();

CREATE VIEW public.judge_project_scope WITH (security_invoker = TRUE) AS
SELECT jca.category_assignment_id, jca.judge_user_id, jca.category_id, p.project_id
  FROM public.judge_category_assignments jca
  JOIN public.categories c ON c.category_id = jca.category_id AND c.is_active
  JOIN public.projects p ON p.category_id = jca.category_id AND p.is_active
 WHERE jca.is_active
   AND (
       public.current_app_role() = 'admin'
       OR (public.current_app_role() = 'judge' AND jca.judge_user_id = public.current_app_user_id())
   );

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories FORCE ROW LEVEL SECURITY;
CREATE POLICY categories_owner_import_read_policy
    ON public.categories FOR SELECT TO techverse_owner
    USING (TRUE);
CREATE POLICY categories_owner_import_insert_policy
    ON public.categories FOR INSERT TO techverse_owner
    WITH CHECK (TRUE);
CREATE POLICY categories_owner_import_update_policy
    ON public.categories FOR UPDATE TO techverse_owner
    USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY categories_read_scope_policy
    ON public.categories FOR SELECT
    USING (public.current_app_role() = 'admin'
        OR (public.current_app_role() = 'judge'
            AND categories.is_active
            AND EXISTS (
                SELECT 1 FROM public.judge_category_assignments jca
                 WHERE jca.category_id = categories.category_id
                   AND jca.judge_user_id = public.current_app_user_id()
                   AND jca.is_active
            )));

ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects FORCE ROW LEVEL SECURITY;
CREATE POLICY projects_owner_import_read_policy
    ON public.projects FOR SELECT TO techverse_owner
    USING (TRUE);
CREATE POLICY projects_owner_import_insert_policy
    ON public.projects FOR INSERT TO techverse_owner
    WITH CHECK (TRUE);
CREATE POLICY projects_owner_import_update_policy
    ON public.projects FOR UPDATE TO techverse_owner
    USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY projects_read_scope_policy
    ON public.projects FOR SELECT
    USING (public.current_app_role() = 'admin'
        OR (public.current_app_role() = 'judge'
            AND projects.is_active
            AND EXISTS (
                SELECT 1
                  FROM public.judge_category_assignments jca
                  JOIN public.categories c ON c.category_id = jca.category_id AND c.is_active
                 WHERE jca.category_id = projects.category_id
                   AND jca.judge_user_id = public.current_app_user_id()
                   AND jca.is_active
            )));

ALTER TABLE public.project_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_members FORCE ROW LEVEL SECURITY;
CREATE POLICY project_members_owner_import_read_policy
    ON public.project_members FOR SELECT TO techverse_owner
    USING (TRUE);
CREATE POLICY project_members_owner_import_insert_policy
    ON public.project_members FOR INSERT TO techverse_owner
    WITH CHECK (TRUE);
CREATE POLICY project_members_owner_import_update_policy
    ON public.project_members FOR UPDATE TO techverse_owner
    USING (TRUE) WITH CHECK (TRUE);
CREATE POLICY project_members_read_scope_policy
    ON public.project_members FOR SELECT
    USING (public.current_app_role() = 'admin'
        OR (public.current_app_role() = 'judge'
            AND EXISTS (
                SELECT 1 FROM public.projects p
                 WHERE p.project_id = project_members.project_id
            )));

ALTER TABLE public.judge_category_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.judge_category_assignments FORCE ROW LEVEL SECURITY;
CREATE POLICY judge_category_assignments_select_policy
    ON public.judge_category_assignments FOR SELECT
    USING (public.current_app_role() = 'admin'
        OR (public.current_app_role() = 'judge' AND judge_user_id = public.current_app_user_id()));
CREATE POLICY judge_category_assignments_admin_insert_policy
    ON public.judge_category_assignments FOR INSERT
    WITH CHECK (public.current_app_role() = 'admin');
CREATE POLICY judge_category_assignments_admin_update_policy
    ON public.judge_category_assignments FOR UPDATE
    USING (public.current_app_role() = 'admin')
    WITH CHECK (public.current_app_role() = 'admin');

ALTER TABLE public.evaluations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluations FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluations_select_policy
    ON public.evaluations FOR SELECT
    USING (public.current_app_role() = 'admin'
        OR (public.current_app_role() = 'judge'
            AND judge_user_id = public.current_app_user_id()
            AND EXISTS (
                SELECT 1 FROM public.judge_project_scope s
                 WHERE s.category_assignment_id = evaluations.category_assignment_id
                   AND s.judge_user_id = evaluations.judge_user_id
                   AND s.category_id = evaluations.category_id
                   AND s.project_id = evaluations.project_id
            )));
CREATE POLICY evaluations_insert_policy
    ON public.evaluations FOR INSERT
    WITH CHECK (public.current_app_role() = 'admin'
        OR (public.current_app_role() = 'judge'
            AND judge_user_id = public.current_app_user_id()
            AND EXISTS (
                SELECT 1 FROM public.judge_project_scope s
                 WHERE s.category_assignment_id = evaluations.category_assignment_id
                   AND s.judge_user_id = evaluations.judge_user_id
                   AND s.category_id = evaluations.category_id
                   AND s.project_id = evaluations.project_id
            )));
CREATE POLICY evaluations_update_policy
    ON public.evaluations FOR UPDATE
    USING (public.current_app_role() = 'admin'
        OR (public.current_app_role() = 'judge'
            AND judge_user_id = public.current_app_user_id()
            AND EXISTS (
                SELECT 1 FROM public.judge_project_scope s
                 WHERE s.category_assignment_id = evaluations.category_assignment_id
                   AND s.judge_user_id = evaluations.judge_user_id
                   AND s.category_id = evaluations.category_id
                   AND s.project_id = evaluations.project_id
            )))
    WITH CHECK (public.current_app_role() = 'admin'
        OR (public.current_app_role() = 'judge'
            AND judge_user_id = public.current_app_user_id()
            AND EXISTS (
                SELECT 1 FROM public.judge_project_scope s
                 WHERE s.category_assignment_id = evaluations.category_assignment_id
                   AND s.judge_user_id = evaluations.judge_user_id
                   AND s.category_id = evaluations.category_id
                   AND s.project_id = evaluations.project_id
            )));

ALTER TABLE public.evaluation_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.evaluation_scores FORCE ROW LEVEL SECURITY;
CREATE POLICY evaluation_scores_select_policy
    ON public.evaluation_scores FOR SELECT
    USING (EXISTS (
        SELECT 1 FROM public.evaluations e
         WHERE e.evaluation_id = evaluation_scores.evaluation_id
    ));
CREATE POLICY evaluation_scores_insert_policy
    ON public.evaluation_scores FOR INSERT
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.evaluations e
         WHERE e.evaluation_id = evaluation_scores.evaluation_id
    ));
CREATE POLICY evaluation_scores_update_policy
    ON public.evaluation_scores FOR UPDATE
    USING (EXISTS (
        SELECT 1 FROM public.evaluations e
         WHERE e.evaluation_id = evaluation_scores.evaluation_id
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.evaluations e
         WHERE e.evaluation_id = evaluation_scores.evaluation_id
    ));

ALTER TABLE public.audit_log_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_log_admin_read_policy
    ON public.audit_log_entries FOR SELECT
    USING (public.current_app_role() = 'admin');
CREATE POLICY audit_log_actor_insert_policy
    ON public.audit_log_entries FOR INSERT
    WITH CHECK (
        actor_user_id = public.current_app_user_id()
        AND public.current_app_role() IN ('judge', 'admin')
        AND pg_catalog.lower(pg_catalog.btrim(action_key)) NOT IN ('evaluation.reopened', 'evaluation.admin_score_corrected')
    );

REVOKE UPDATE, DELETE, TRUNCATE ON TABLE public.audit_log_entries FROM PUBLIC;

COMMIT;
