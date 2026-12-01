import { isUuid } from '../judge/score-validation.js';

const participationStatuses = new Set(['registered', 'exhibited', 'not_exhibited', 'withdrawn']);
const accountRoles = new Set(['judge', 'admin']);
const resetCountKeys = Object.freeze({
  test_evaluations: [
    'evaluation_score_rows', 'evaluations', 'judge_sets_to_reopen',
    'project_members', 'projects', 'category_assignments',
  ],
  full_event_data: [
    'evaluation_score_rows', 'evaluations', 'judge_sets_to_reopen',
    'project_members', 'projects', 'category_assignments',
  ],
});

export function parseParticipationChange(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || !participationStatuses.has(body.status)
      || typeof body.reason !== 'string'
      || body.reason.trim().length < 1
      || body.reason.trim().length > 1000) {
    throw new TypeError('Choose a valid participation status and provide a reason.');
  }
  return { status: body.status, reason: body.reason.trim() };
}

export function parseEvaluationReopen(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || typeof body.reason !== 'string'
      || body.reason.trim().length < 1
      || body.reason.trim().length > 1000) {
    throw new TypeError('A reason is required to reopen an evaluation set.');
  }
  return body.reason.trim();
}

export function parseScoreCorrection(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || !Number.isInteger(body.score) || body.score < 0 || body.score > 10
      || typeof body.reason !== 'string'
      || body.reason.trim().length < 1
      || body.reason.trim().length > 1000) {
    throw new TypeError('Provide a score from 0 to 10 and a correction reason.');
  }
  return { score: body.score, reason: body.reason.trim() };
}

export function parseAccountCreation(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || typeof body.login_id !== 'string'
      || body.login_id.trim().length < 1 || body.login_id.trim().length > 80
      || typeof body.display_name !== 'string'
      || body.display_name.trim().length < 1 || body.display_name.trim().length > 120
      || !accountRoles.has(body.role)
      || typeof body.reason !== 'string'
      || body.reason.trim().length < 1 || body.reason.trim().length > 1000) {
    throw new TypeError('Provide a display name, login ID, judge/admin role and audit reason.');
  }
  return {
    loginId: body.login_id.trim(),
    displayName: body.display_name.trim(),
    role: body.role,
    reason: body.reason.trim(),
  };
}

export function parseAccountRoleChange(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || !accountRoles.has(body.role)
      || typeof body.reason !== 'string'
      || body.reason.trim().length < 1 || body.reason.trim().length > 1000) {
    throw new TypeError('Choose a judge/admin role and provide an audit reason.');
  }
  return { role: body.role, reason: body.reason.trim() };
}

export function parseAccountActiveChange(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || typeof body.is_active !== 'boolean'
      || typeof body.reason !== 'string'
      || body.reason.trim().length < 1 || body.reason.trim().length > 1000) {
    throw new TypeError('Choose an account status and provide an audit reason.');
  }
  return { isActive: body.is_active, reason: body.reason.trim() };
}

export function parseResetRequest(body, scope, eventMode) {
  const keys = resetCountKeys[scope];
  const expectedPhrase = eventMode === 'live_event'
    ? (scope === 'test_evaluations' ? 'AUTHORIZE LIVE EVENT EVALUATION RESET' : 'AUTHORIZE LIVE EVENT DATA RESET')
    : (scope === 'test_evaluations' ? 'RESET TEST EVALUATIONS' : 'RESET ALL EVENT DATA');
  if (!keys || !body || typeof body !== 'object' || Array.isArray(body)
      || typeof body.reason !== 'string' || body.reason.trim().length < 10 || body.reason.trim().length > 1000
      || body.confirmation !== expectedPhrase
      || body.backup_verified !== true
      || !body.expected_counts || typeof body.expected_counts !== 'object' || Array.isArray(body.expected_counts)
      || Object.keys(body.expected_counts).length !== keys.length
      || keys.some((key) => !Object.hasOwn(body.expected_counts, key)
        || !Number.isSafeInteger(body.expected_counts[key]) || body.expected_counts[key] < 0)) {
    throw new TypeError('Provide a detailed reason, confirm the displayed counts, verify a backup, and enter the required confirmation phrase.');
  }
  return {
    reason: body.reason.trim(),
    confirmation: body.confirmation,
    backupVerified: true,
    expectedCounts: body.expected_counts,
  };
}

export { isUuid };
