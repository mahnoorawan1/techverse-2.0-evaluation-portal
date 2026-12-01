import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { authenticate, requirePasswordChanged, requireRole, runWithAuthenticatedDatabase } from '../middleware/authenticate.js';
import { isUuid, parseScorePayload, ScoreValidationError, validateScoresAgainstCriteria } from '../judge/score-validation.js';

const router = Router();

router.use(authenticate, requireRole('judge'), requirePasswordChanged);

function sendDatabaseError(response, error) {
  if (error instanceof ScoreValidationError) {
    return response.status(400).json({ error: error.message });
  }
  if (error.code === 'P0001') {
    return response.status(409).json({ error: 'The evaluation is not available in its current state.' });
  }
  if (['23503', '23505', '23514'].includes(error.code)) {
    return response.status(409).json({ error: 'The evaluation could not be saved in its current state.' });
  }
  return response.status(503).json({ error: 'Evaluation service unavailable.' });
}

router.get('/dashboard', async (request, response) => {
  try {
    const { user, result } = await runWithAuthenticatedDatabase(request, async (client, session) => {
      const categoriesResult = await client.query(
        `SELECT c.category_id, c.category_key, c.display_name
           FROM public.judge_category_assignments AS assignment
           JOIN public.categories AS c ON c.category_id = assignment.category_id
          WHERE assignment.judge_user_id = $1::uuid
            AND assignment.is_active
            AND c.is_active
          ORDER BY c.display_name`,
        [session.user_id],
      );

      const projectsResult = await client.query(
        `SELECT scope.category_assignment_id,
                scope.category_id,
                category.display_name AS category_name,
                project.project_id,
                project.project_name,
                project.participation_status,
                evaluation.evaluation_id,
                evaluation.status AS evaluation_status,
                evaluation.submitted_at,
                COALESCE(score_counts.score_count, 0)::integer AS saved_score_count,
                COALESCE(criterion_counts.criterion_count, 0)::integer AS criterion_count
           FROM public.judge_project_scope AS scope
           JOIN public.projects AS project ON project.project_id = scope.project_id
           JOIN public.categories AS category ON category.category_id = scope.category_id
           LEFT JOIN public.evaluations AS evaluation
             ON evaluation.judge_user_id = scope.judge_user_id
            AND evaluation.project_id = scope.project_id
           LEFT JOIN LATERAL (
             SELECT count(*) AS score_count
               FROM public.evaluation_scores AS score
              WHERE score.evaluation_id = evaluation.evaluation_id
                AND score.rubric_id = evaluation.rubric_id
           ) AS score_counts ON evaluation.evaluation_id IS NOT NULL
           LEFT JOIN LATERAL (
             SELECT count(*) AS criterion_count
               FROM public.rubric_criteria AS criterion
              WHERE criterion.rubric_id = evaluation.rubric_id
           ) AS criterion_counts ON evaluation.evaluation_id IS NOT NULL
          WHERE scope.judge_user_id = $1::uuid
          ORDER BY category.display_name, project.project_name`,
        [session.user_id],
      );

      const setResult = await client.query(
        `SELECT status, submission_no, submitted_at
           FROM public.judge_evaluation_sets
          WHERE judge_user_id = $1::uuid`,
        [session.user_id],
      );

      const projects = projectsResult.rows.map((row) => {
        const eligible = ['registered', 'exhibited'].includes(row.participation_status);
        let completionStatus = 'not_started';
        if (!eligible) completionStatus = 'excluded';
        else if (row.evaluation_status === 'submitted') completionStatus = 'submitted';
        else if (row.evaluation_id && row.saved_score_count === 5 && row.criterion_count === 5) {
          completionStatus = 'ready_to_submit';
        } else if (row.evaluation_id) completionStatus = 'in_progress';

        return {
          id: row.project_id,
          name: row.project_name,
          category: { id: row.category_id, name: row.category_name },
          participationStatus: row.participation_status,
          required: eligible,
          evaluation: {
            id: row.evaluation_id,
            status: row.evaluation_status,
            completionStatus,
            completed: row.evaluation_status === 'submitted',
            savedScoreCount: row.saved_score_count,
            criterionCount: row.evaluation_id ? row.criterion_count : 5,
            submittedAt: row.submitted_at,
          },
        };
      });
      const requiredProjects = projects.filter((project) => project.required);
      const submittedCount = requiredProjects.filter((project) => project.evaluation.completed).length;

      return {
        categories: categoriesResult.rows.map((row) => ({
          id: row.category_id,
          key: row.category_key,
          name: row.display_name,
        })),
        summary: {
          assignedProjectCount: projects.length,
          requiredProjectCount: requiredProjects.length,
          submittedEvaluationCount: submittedCount,
          remainingEvaluationCount: requiredProjects.length - submittedCount,
        },
        submission: setResult.rows[0]
          ? {
              status: setResult.rows[0].status,
              submissionNo: setResult.rows[0].submission_no,
              submittedAt: setResult.rows[0].submitted_at,
            }
          : null,
        projects,
      };
    });

    return response.json({ judge: { id: user.user_id }, ...result });
  } catch (error) {
    return sendDatabaseError(response, error);
  }
});

router.get('/projects/:projectId', async (request, response) => {
  if (!isUuid(request.params.projectId)) {
    return response.status(400).json({ error: 'A valid project ID is required.' });
  }
  try {
    const { result } = await runWithAuthenticatedDatabase(request, async (client, session) => {
      const projectResult = await client.query(
        `SELECT scope.category_assignment_id,
                scope.category_id,
                project.project_id,
                project.project_name,
                project.participation_status,
                category.category_key,
                category.display_name AS category_name
           FROM public.judge_project_scope AS scope
           JOIN public.projects AS project ON project.project_id = scope.project_id
           JOIN public.categories AS category ON category.category_id = scope.category_id
          WHERE scope.judge_user_id = $1::uuid
            AND project.project_id = $2::uuid`,
        [session.user_id, request.params.projectId],
      );
      if (projectResult.rows.length !== 1) return { status: 404, body: { error: 'Project not found.' } };
      const project = projectResult.rows[0];

      const evaluationResult = await client.query(
        `SELECT evaluation_id, rubric_id, status, submitted_at
           FROM public.evaluations
          WHERE judge_user_id = $1::uuid AND project_id = $2::uuid`,
        [session.user_id, project.project_id],
      );
      const evaluation = evaluationResult.rows[0] ?? null;

      let rubricId = evaluation?.rubric_id;
      if (!rubricId) {
        const rubricResult = await client.query(
          `SELECT rubric_id
             FROM public.rubrics
            WHERE category_id = $1::uuid AND status = 'published'
            ORDER BY version_no DESC
            LIMIT 1`,
          [project.category_id],
        );
        rubricId = rubricResult.rows[0]?.rubric_id;
      }
      if (!rubricId) {
        return { status: 409, body: { error: 'No published rubric is available for this category.' } };
      }

      const rubricRows = await client.query(
        `SELECT rubric.rubric_id,
                rubric.rubric_name,
                rubric.version_no,
                rubric.max_score AS rubric_max_score,
                criterion.criterion_id,
                criterion.sort_order AS criterion_order,
                criterion.criterion_name,
                criterion.max_score AS criterion_max_score,
                level.level_key,
                level.level_name,
                level.sort_order AS level_order,
                level.min_score,
                level.max_score AS level_max_score,
                level.description AS level_description,
                score.score
           FROM public.rubrics AS rubric
           JOIN public.rubric_criteria AS criterion ON criterion.rubric_id = rubric.rubric_id
           LEFT JOIN public.rubric_levels AS level
             ON level.rubric_id = criterion.rubric_id
            AND level.criterion_id = criterion.criterion_id
           LEFT JOIN public.evaluation_scores AS score
             ON score.rubric_id = criterion.rubric_id
            AND score.criterion_id = criterion.criterion_id
            AND score.evaluation_id = $2::uuid
          WHERE rubric.rubric_id = $1::uuid
          ORDER BY criterion.sort_order, level.sort_order`,
        [rubricId, evaluation?.evaluation_id ?? null],
      );

      const criteriaById = new Map();
      for (const row of rubricRows.rows) {
        let criterion = criteriaById.get(row.criterion_id);
        if (!criterion) {
          criterion = {
            id: row.criterion_id,
            order: row.criterion_order,
            name: row.criterion_name,
            maxScore: row.criterion_max_score,
            score: row.score,
            levels: [],
          };
          criteriaById.set(row.criterion_id, criterion);
        }
        if (row.level_key !== null) {
          criterion.levels.push({
            key: row.level_key,
            name: row.level_name,
            order: row.level_order,
            minScore: row.min_score,
            maxScore: row.level_max_score,
            description: row.level_description,
          });
        }
      }
      if (criteriaById.size !== 5) {
        return { status: 409, body: { error: 'The assigned rubric is not ready for evaluation.' } };
      }

      const rubricRow = rubricRows.rows[0];
      return {
        status: 200,
        body: {
          project: {
            id: project.project_id,
            name: project.project_name,
            participationStatus: project.participation_status,
            category: {
              id: project.category_id,
              key: project.category_key,
              name: project.category_name,
            },
          },
          evaluation: evaluation
            ? { id: evaluation.evaluation_id, status: evaluation.status, submittedAt: evaluation.submitted_at }
            : { id: null, status: 'not_started', submittedAt: null },
          rubric: {
            id: rubricRow.rubric_id,
            name: rubricRow.rubric_name,
            version: rubricRow.version_no,
            maxScore: rubricRow.rubric_max_score,
            criteria: [...criteriaById.values()],
          },
        },
      };
    });
    return response.status(result.status).json(result.body);
  } catch (error) {
    return sendDatabaseError(response, error);
  }
});

router.put('/projects/:projectId/evaluation', async (request, response) => {
  if (!isUuid(request.params.projectId)) {
    return response.status(400).json({ error: 'A valid project ID is required.' });
  }
  let scores;
  try {
    scores = parseScorePayload(request.body);
  } catch (error) {
    return sendDatabaseError(response, error);
  }

  try {
    const { result } = await runWithAuthenticatedDatabase(request, async (client, session) => {
      const projectResult = await client.query(
        `SELECT scope.category_assignment_id,
                scope.category_id,
                project.participation_status
           FROM public.judge_project_scope AS scope
           JOIN public.projects AS project ON project.project_id = scope.project_id
          WHERE scope.judge_user_id = $1::uuid
            AND project.project_id = $2::uuid`,
        [session.user_id, request.params.projectId],
      );
      if (projectResult.rows.length !== 1) {
        return { status: 404, body: { error: 'Project not found.' } };
      }
      const project = projectResult.rows[0];
      if (!['registered', 'exhibited'].includes(project.participation_status)) {
        return { status: 409, body: { error: 'This project is not eligible for evaluation.' } };
      }

      const setResult = await client.query(
        `SELECT status
           FROM public.judge_evaluation_sets
          WHERE judge_user_id = $1::uuid`,
        [session.user_id],
      );
      if (setResult.rows[0]?.status === 'submitted') {
        return { status: 409, body: { error: 'Your evaluation set is submitted. Ask an administrator to reopen it before editing.' } };
      }

      let evaluationResult = await client.query(
        `SELECT evaluation_id, rubric_id, status
           FROM public.evaluations
          WHERE judge_user_id = $1::uuid AND project_id = $2::uuid`,
        [session.user_id, request.params.projectId],
      );
      let evaluation = evaluationResult.rows[0] ?? null;
      if (evaluation?.status === 'submitted') {
        return { status: 409, body: { error: 'This evaluation is submitted and locked.' } };
      }

      let rubricId = evaluation?.rubric_id;
      if (!rubricId) {
        const rubricResult = await client.query(
          `SELECT rubric_id
             FROM public.rubrics
            WHERE category_id = $1::uuid AND status = 'published'
            ORDER BY version_no DESC
            LIMIT 1`,
          [project.category_id],
        );
        rubricId = rubricResult.rows[0]?.rubric_id;
      }
      if (!rubricId) {
        return { status: 409, body: { error: 'No published rubric is available for this category.' } };
      }

      const criteriaResult = await client.query(
        `SELECT criterion_id, max_score
           FROM public.rubric_criteria
          WHERE rubric_id = $1::uuid
          ORDER BY sort_order`,
        [rubricId],
      );
      validateScoresAgainstCriteria(scores, criteriaResult.rows);

      if (!evaluation) {
        await client.query(
          `INSERT INTO public.evaluations
             (evaluation_id, category_assignment_id, judge_user_id, project_id, category_id, rubric_id, status)
           VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, $6::uuid, 'draft')
           ON CONFLICT (judge_user_id, project_id) DO NOTHING`,
          [randomUUID(), project.category_assignment_id, session.user_id,
            request.params.projectId, project.category_id, rubricId],
        );
        evaluationResult = await client.query(
          `SELECT evaluation_id, rubric_id, status
             FROM public.evaluations
            WHERE judge_user_id = $1::uuid AND project_id = $2::uuid`,
          [session.user_id, request.params.projectId],
        );
        evaluation = evaluationResult.rows[0] ?? null;
        if (!evaluation || evaluation.status !== 'draft' || evaluation.rubric_id !== rubricId) {
          return { status: 409, body: { error: 'The evaluation could not be opened for editing.' } };
        }
      }

      for (const [criterionId, score] of scores) {
        await client.query(
          `INSERT INTO public.evaluation_scores (evaluation_id, rubric_id, criterion_id, score)
           VALUES ($1::uuid, $2::uuid, $3::uuid, $4::smallint)
           ON CONFLICT (evaluation_id, criterion_id)
           DO UPDATE SET score = EXCLUDED.score`,
          [evaluation.evaluation_id, evaluation.rubric_id, criterionId, score],
        );
      }

      return {
        status: 200,
        body: {
          evaluation: {
            id: evaluation.evaluation_id,
            status: 'draft',
            savedScoreCount: 5,
          },
        },
      };
    });
    return response.status(result.status).json(result.body);
  } catch (error) {
    return sendDatabaseError(response, error);
  }
});

router.post('/submit-all', async (request, response) => {
  try {
    const { result } = await runWithAuthenticatedDatabase(request, async (client) => {
      const submissionResult = await client.query(
        'SELECT judge_user_id, submission_no, submitted_at FROM public.submit_current_judge_evaluation_set()',
      );
      return submissionResult.rows[0];
    });
    return response.status(200).json({
      submitted: true,
      submission: {
        submissionNo: result.submission_no,
        submittedAt: result.submitted_at,
      },
    });
  } catch (error) {
    return sendDatabaseError(response, error);
  }
});

export default router;
