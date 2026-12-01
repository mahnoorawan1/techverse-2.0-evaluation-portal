import { randomBytes, randomUUID } from 'node:crypto';
import { Router } from 'express';
import argon2 from 'argon2';
import { config } from '../config.js';
import { authenticate, requirePasswordChanged, requireRole, runWithAuthenticatedDatabase } from '../middleware/authenticate.js';
import {
  isUuid,
  parseAccountActiveChange,
  parseAccountCreation,
  parseAccountRoleChange,
  parseEvaluationReopen,
  parseParticipationChange,
  parseScoreCorrection,
  parseResetRequest,
} from '../admin/input-validation.js';
import { buildProjectResult, buildResultsOverview } from '../results/compute-results.js';
import { loadResultsInputs } from '../results/load-results.js';

const router = Router();
router.use(authenticate, requireRole('admin', 'super_admin'), requirePasswordChanged);


function sendDatabaseError(response, error, fallback = 'Administrative request failed.') {
  console.error('[ADMIN DATABASE ERROR]', {
    code: error.code,
    message: error.message,
    detail: error.detail,
    where: error.where,
    schema: error.schema,
    table: error.table,
    column: error.column,
  });

  if (error.code === 'P0001') return response.status(409).json({ error: 'The requested change is not allowed in the current state.' });
  if (['23503', '23505', '23514', '22P02'].includes(error.code)) {
    return response.status(409).json({ error: 'The requested change conflicts with current event data.' });
  }
  return response.status(503).json({ error: fallback });
}

function sendInputError(response, error) {
  if (error instanceof TypeError) return response.status(400).json({ error: error.message });
  return null;
}

router.get('/dashboard', async (request, response) => {
  try {
    const { result } = await runWithAuthenticatedDatabase(request, async (client) => {
     
      const categories = await client.query(`
        SELECT c.category_id, c.category_key, c.display_name,
               COUNT(p.project_id)::integer AS project_count,
               COUNT(p.project_id) FILTER (WHERE p.participation_status = 'exhibited')::integer AS exhibited_count,
               COUNT(p.project_id) FILTER (WHERE p.participation_status = 'not_exhibited')::integer AS not_exhibited_count,
               COUNT(p.project_id) FILTER (WHERE p.participation_status = 'withdrawn')::integer AS withdrawn_count
          FROM public.categories AS c
          LEFT JOIN public.projects AS p ON p.category_id = c.category_id AND p.is_active
         WHERE c.is_active
         GROUP BY c.category_id, c.category_key, c.display_name
         ORDER BY c.display_name`);

      const judges = await client.query(
        'SELECT * FROM public.list_admin_judge_progress()'
      );

      const results = await client.query(`
        SELECT project_id, project_name, submitted_judge_count,
               average_score_out_of_50
          FROM public.competitive_project_results
         ORDER BY average_score_out_of_50 DESC, project_name`);

      return {
        categories: categories.rows,
        judges: judges.rows,
        results: results.rows
      };

    });
    return response.json({ dashboard: result });
  } catch (error) {
    return sendDatabaseError(response, error, 'Dashboard data is temporarily unavailable.');
  }
});

router.get('/projects', async (request, response) => {
  try {
    const { result } = await runWithAuthenticatedDatabase(request, async (client) => client.query(`
      SELECT project.project_id, project.project_name, project.participation_status,
             project.participation_reason, project.participation_updated_at,
             category.category_id, category.category_key, category.display_name AS category_name,
             COUNT(DISTINCT assignment.judge_user_id)::integer AS assigned_judge_count,
             COUNT(DISTINCT evaluation.judge_user_id) FILTER (WHERE evaluation.status = 'submitted')::integer AS submitted_judge_count
        FROM public.projects AS project
        JOIN public.categories AS category ON category.category_id = project.category_id
        LEFT JOIN public.judge_category_assignments AS assignment
          ON assignment.category_id = project.category_id AND assignment.is_active
        LEFT JOIN public.evaluations AS evaluation
          ON evaluation.project_id = project.project_id
         AND evaluation.judge_user_id = assignment.judge_user_id
       WHERE project.is_active AND category.is_active
       GROUP BY project.project_id, project.project_name, project.participation_status,
                project.participation_reason, project.participation_updated_at,
                category.category_id, category.category_key, category.display_name
       ORDER BY category.display_name, project.project_name`));
    return response.json({ projects: result.rows });
  } catch (error) {
    return sendDatabaseError(response, error, 'Project monitoring data is temporarily unavailable.');
  }
});

router.patch('/projects/:projectId/participation', async (request, response) => {
  if (!isUuid(request.params.projectId)) return response.status(400).json({ error: 'A valid project ID is required.' });
  let change;
  try { change = parseParticipationChange(request.body); }
  catch (error) { return sendInputError(response, error); }

  try {
    const { result } = await runWithAuthenticatedDatabase(request, async (client) => {
      const { rows } = await client.query(`
        UPDATE public.projects
           SET participation_status = $2::text,
               participation_reason = $3::text
         WHERE project_id = $1::uuid
        RETURNING project_id, project_name, participation_status,
                  participation_reason, participation_updated_at`,
      [request.params.projectId, change.status, change.reason]);
      return rows[0] ?? null;
    });
    if (!result) return response.status(404).json({ error: 'Project not found.' });
    return response.json({ project: result });
  } catch (error) {
    return sendDatabaseError(response, error, 'Project status could not be updated.');
  }
});

router.post('/judges/:judgeId/reopen', async (request, response) => {
  if (!isUuid(request.params.judgeId)) return response.status(400).json({ error: 'A valid judge ID is required.' });
  let reason;
  try { reason = parseEvaluationReopen(request.body); }
  catch (error) { return sendInputError(response, error); }

  try {
    await runWithAuthenticatedDatabase(request, async (client) => {
      await client.query(
        'SELECT public.reopen_judge_evaluation_set($1::uuid, $2::text)',
        [request.params.judgeId, reason],
      );
    });
    return response.json({ reopened: true, judgeId: request.params.judgeId });
  } catch (error) {
    return sendDatabaseError(response, error, 'The evaluation set could not be reopened.');
  }
});

router.post('/evaluations/:evaluationId/criteria/:criterionId/correction', async (request, response) => {
  if (!isUuid(request.params.evaluationId) || !isUuid(request.params.criterionId)) {
    return response.status(400).json({ error: 'Valid evaluation and criterion IDs are required.' });
  }
  let correction;
  try { correction = parseScoreCorrection(request.body); }
  catch (error) { return sendInputError(response, error); }

  try {
    await runWithAuthenticatedDatabase(request, async (client) => {
      await client.query(
        'SELECT public.correct_submitted_evaluation_score($1::uuid, $2::uuid, $3::smallint, $4::text)',
        [request.params.evaluationId, request.params.criterionId, correction.score, correction.reason],
      );
    });
    return response.json({ corrected: true });
  } catch (error) {
    return sendDatabaseError(response, error, 'The submitted score could not be corrected.');
  }
});

// Competition results: category overview, podium and ranked project list.
router.get('/results', async (request, response) => {
  try {
    const { result } = await runWithAuthenticatedDatabase(request, async (client) => (
      buildResultsOverview(await loadResultsInputs(client))
    ));
    response.set('Cache-Control', 'no-store');
    return response.json(result);
  } catch (error) {
    return sendDatabaseError(response, error, 'Results are temporarily unavailable.');
  }
});

// One project's judge-wise and criterion-wise result breakdown.
router.get('/results/projects/:projectId', async (request, response) => {
  if (!isUuid(request.params.projectId)) return response.status(400).json({ error: 'A valid project ID is required.' });
  try {
    const { result } = await runWithAuthenticatedDatabase(request, async (client) => (
      buildProjectResult(await loadResultsInputs(client), request.params.projectId.toLowerCase())
    ));
    if (!result) return response.status(404).json({ error: 'Project not found.' });
    response.set('Cache-Control', 'no-store');
    return response.json(result);
  } catch (error) {
    return sendDatabaseError(response, error, 'Project result is temporarily unavailable.');
  }
});

router.get('/evaluations', async (request, response) => {
  try {
    const { result } = await runWithAuthenticatedDatabase(request, async (client) => client.query(
      'SELECT * FROM public.list_admin_evaluation_details()',
    ));
    const evaluations = new Map();
    for (const row of result.rows) {
      if (!evaluations.has(row.evaluation_id)) {
        evaluations.set(row.evaluation_id, {
          id: row.evaluation_id,
          judgeId: row.judge_user_id,
          judgeName: row.judge_display_name,
          projectId: row.project_id,
          projectName: row.project_name,
          categoryId: row.category_id,
          categoryName: row.category_name,
          status: row.evaluation_status,
          submittedAt: row.submitted_at,
          criteria: [],
        });
      }
      evaluations.get(row.evaluation_id).criteria.push({
        id: row.criterion_id,
        name: row.criterion_name,
        order: row.criterion_order,
        score: row.score,
      });
    }
    response.set('Cache-Control', 'no-store');
    return response.json({ evaluations: [...evaluations.values()] });
  } catch (error) {
    return sendDatabaseError(response, error, 'Evaluation review data is temporarily unavailable.');
  }
});

router.get('/audit', async (request, response) => {
  try {
    const { result } = await runWithAuthenticatedDatabase(request, async (client) => client.query(`
      SELECT audit_log_id, actor_user_id, action_key, target_type, target_id,
             reason, before_data, after_data, occurred_at
        FROM public.audit_log_entries
       ORDER BY occurred_at DESC
       LIMIT 100`));
    return response.json({ entries: result.rows });
  } catch (error) {
    return sendDatabaseError(response, error, 'Audit history is temporarily unavailable.');
  }
});

router.get('/accounts', requireRole('super_admin'), async (request, response) => {
  try {
    const { result } = await runWithAuthenticatedDatabase(request, async (client) => client.query(
      'SELECT * FROM public.list_super_admin_accounts()',
    ));
    response.set('Cache-Control', 'no-store');
    return response.json({ accounts: result.rows });
  } catch (error) {
    return sendDatabaseError(response, error, 'Account list is temporarily unavailable.');
  }
});

router.get('/super-admin/system-status', requireRole('super_admin'), (_request, response) => {
  response.set('Cache-Control', 'no-store');
  return response.json({
    eventMode: config.portalEventMode,
    resetsEnabled: config.portalEventMode === 'testing' ? config.allowTestEventResets : config.allowLiveEventResets,
    liveEventResetOverride: config.portalEventMode === 'live_event' && config.allowLiveEventResets,
  });
});

router.get('/super-admin/reset/:scope/preview', requireRole('super_admin'), async (request, response) => {
  const scopeMap = { 'test-evaluations': 'test_evaluations', 'full-event-data': 'full_event_data' };
  const scope = scopeMap[request.params.scope];
  if (!scope) return response.status(404).json({ error: 'Reset scope not found.' });
  try {
    const { result } = await runWithAuthenticatedDatabase(request, (client) => client.query(
      'SELECT public.preview_super_admin_reset($1::text) AS preview', [scope],
    ));
    response.set('Cache-Control', 'no-store');
    return response.json({ preview: result.rows[0].preview });
  } catch (error) {
    return sendDatabaseError(response, error, 'Reset preview is temporarily unavailable.');
  }
});

router.post('/super-admin/reset/:scope', requireRole('super_admin'), async (request, response) => {
  const scopeMap = { 'test-evaluations': 'test_evaluations', 'full-event-data': 'full_event_data' };
  const scope = scopeMap[request.params.scope];
  if (!scope) return response.status(404).json({ error: 'Reset scope not found.' });
  const resetAllowed = config.portalEventMode === 'testing' ? config.allowTestEventResets : config.allowLiveEventResets;
  if (!resetAllowed) {
    return response.status(403).json({ error: 'Global resets are disabled for this environment.' });
  }

  let reset;
  try { reset = parseResetRequest(request.body, scope, config.portalEventMode); }
  catch (error) { return sendInputError(response, error); }

  const databaseConfirmation = scope === 'test_evaluations' ? 'RESET TEST EVALUATIONS' : 'RESET ALL EVENT DATA';
  try {
    const { result } = await runWithAuthenticatedDatabase(request, (client) => client.query(
      `SELECT public.execute_super_admin_reset($1::text, $2::text, $3::text, $4::jsonb) AS outcome`,
      [scope, reset.reason, databaseConfirmation, JSON.stringify(reset.expectedCounts)],
    ));
    response.set('Cache-Control', 'no-store');
    return response.json({ reset: result.rows[0].outcome });
  } catch (error) {
    return sendDatabaseError(response, error, 'The reset could not be completed. No changes were committed.');
  }
});

router.post('/accounts', requireRole('super_admin'), async (request, response) => {
  let account;
  try { account = parseAccountCreation(request.body); }
  catch (error) { return sendInputError(response, error); }

  const temporaryPassword = randomBytes(24).toString('base64url');
  const passwordHash = await argon2.hash(temporaryPassword, { type: argon2.argon2id });
  const userId = randomUUID();
  try {
    await runWithAuthenticatedDatabase(request, async (client) => {
      await client.query(
        `SELECT public.create_application_account(
           $1::uuid, $2::text, $3::text, $4::text, $5::text, $6::text
         )`,
        [userId, account.role, account.loginId, passwordHash, account.displayName, account.reason],
      );
    });
    response.set('Cache-Control', 'no-store');
    response.set('Pragma', 'no-cache');
    return response.status(201).json({
      account: { id: userId, loginId: account.loginId, displayName: account.displayName, role: account.role },
      temporaryCredential: { loginId: account.loginId, password: temporaryPassword },
    });
  } catch (error) {
    return sendDatabaseError(response, error, 'Account could not be created.');
  }
});

router.patch('/accounts/:userId/role', requireRole('super_admin'), async (request, response) => {
  if (!isUuid(request.params.userId)) return response.status(400).json({ error: 'A valid account ID is required.' });
  let change;
  try { change = parseAccountRoleChange(request.body); }
  catch (error) { return sendInputError(response, error); }

  try {
    await runWithAuthenticatedDatabase(request, async (client) => {
      await client.query(
        'SELECT public.change_application_account_role($1::uuid, $2::text, $3::text)',
        [request.params.userId, change.role, change.reason],
      );
    });
    return response.json({ updated: true });
  } catch (error) {
    return sendDatabaseError(response, error, 'Account role could not be updated.');
  }
});

router.patch('/accounts/:userId/active', requireRole('super_admin'), async (request, response) => {
  if (!isUuid(request.params.userId)) return response.status(400).json({ error: 'A valid account ID is required.' });
  let change;
  try { change = parseAccountActiveChange(request.body); }
  catch (error) { return sendInputError(response, error); }

  try {
    await runWithAuthenticatedDatabase(request, async (client) => {
      await client.query(
        'SELECT public.set_application_account_active($1::uuid, $2::boolean, $3::text)',
        [request.params.userId, change.isActive, change.reason],
      );
    });
    return response.json({ updated: true });
  } catch (error) {
    return sendDatabaseError(response, error, 'Account status could not be updated.');
  }
});

export default router;
