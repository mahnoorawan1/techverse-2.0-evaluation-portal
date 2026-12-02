import test from 'node:test';
import assert from 'node:assert/strict';

// Import helpers with a syntactically valid, unused runtime URL. These tests do
// not establish a PostgreSQL connection.
process.env.DATABASE_URL = 'postgresql://runtime_login:unused@127.0.0.1:5432/unused';
process.env.DATABASE_SSL = 'false';

const { verifyPassword } = await import('../src/auth/passwords.js');
const { createSessionToken, hashSessionToken } = await import('../src/auth/session.js');
const { buildAuthDiagnostic } = await import('../src/auth/safe-diagnostics.js');
const { requireRole, requirePasswordChanged } = await import('../src/middleware/authenticate.js');
const { requireTrustedOriginForMutation } = await import('../src/middleware/origin.js');
const { config } = await import('../src/config.js');
const { isUuid, parseScorePayload, ScoreValidationError, validateScoresAgainstCriteria } = await import('../src/judge/score-validation.js');
const {
  parseParticipationChange,
  parseEvaluationReopen,
  parseScoreCorrection,
  parseAccountCreation,
  parseAccountRoleChange,
  parseAccountActiveChange,
  parseResetRequest,
} = await import('../src/admin/input-validation.js');
import argon2 from 'argon2';

test('Argon2id password verification accepts only the matching password', async () => {
  const password = 'test-only-password';
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

  assert.match(passwordHash, /^\$argon2id\$/);
  assert.equal(await verifyPassword(passwordHash, password), true);
  assert.equal(await verifyPassword(passwordHash, 'wrong-password'), false);
  assert.equal(await verifyPassword(null, password), false);
});

test('session tokens are random opaque values and only their 32-byte digests are stored', () => {
  const firstToken = createSessionToken();
  const secondToken = createSessionToken();

  assert.match(firstToken, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(firstToken, secondToken);
  assert.equal(hashSessionToken(firstToken).length, 32);
  assert.notDeepEqual(hashSessionToken(firstToken), hashSessionToken(secondToken));
});

test('authentication diagnostics identify failure stage and redact credential material', () => {
  const sessionToken = 'A'.repeat(43);
  const passwordHash = '$argon2id$v=19$m=65536,t=3,p=4$testsalt$testhash';
  const error = {
    code: '42501',
    message: `password=plaintext token=${sessionToken} hash=${passwordHash} db=postgresql://user:secret@db.example/app`,
  };
  const diagnostic = buildAuthDiagnostic('credential_lookup_failed', error);
  const serialized = JSON.stringify(diagnostic);

  assert.equal(diagnostic.stage, 'credential_lookup_failed');
  assert.equal(diagnostic.databaseErrorCode, '42501');
  assert.match(diagnostic.databaseErrorMessage, /token=\[redacted\]/);
  assert.doesNotMatch(serialized, /plaintext|A{43}|\$argon2id\$|user:secret@db\.example/);
  assert.equal(Object.hasOwn(diagnostic, 'loginId'), false);

  assert.deepEqual(buildAuthDiagnostic('password_verification_failed'), {
    event: 'authentication_failure',
    stage: 'password_verification_failed',
  });
});

const criterionIds = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
  '33333333-3333-4333-8333-333333333333',
  '44444444-4444-4444-8444-444444444444',
  '55555555-5555-4555-8555-555555555555',
];

test('judge score validation requires five unique UUID criteria and integer scores from 0 to 10', () => {
  const body = { scores: criterionIds.map((criterion_id, index) => ({ criterion_id, score: index * 2 })) };
  const scores = parseScorePayload(body);
  const criteria = criterionIds.map((criterion_id) => ({ criterion_id, max_score: 10 }));

  assert.equal(scores.size, 5);
  assert.doesNotThrow(() => validateScoresAgainstCriteria(scores, criteria));
  assert.throws(() => parseScorePayload({ scores: body.scores.slice(1) }), ScoreValidationError);
  assert.throws(() => parseScorePayload({ scores: [...body.scores.slice(0, 4), body.scores[0]] }), ScoreValidationError);
  assert.throws(() => parseScorePayload({ scores: body.scores.map((item, index) => index ? item : { ...item, score: 10.5 }) }), ScoreValidationError);
  assert.throws(() => parseScorePayload({ scores: body.scores.map((item, index) => index ? item : { ...item, score: 11 }) }), ScoreValidationError);
  assert.throws(() => validateScoresAgainstCriteria(scores, criteria.map((item, index) => index === 1 ? { ...item, max_score: 1 } : item)), ScoreValidationError);
  assert.equal(isUuid(criterionIds[0]), true);
  assert.equal(isUuid('not-a-uuid'), false);
});

test('judge role middleware allows only the database-derived judge role', () => {
  const response = {
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  let nextCalled = false;
  requireRole('judge')({ auth: { role: 'judge' } }, response, () => { nextCalled = true; });
  assert.equal(nextCalled, true);

  const deniedResponse = { ...response, statusCode: 200, body: null };
  nextCalled = false;
  requireRole('judge')({ auth: { role: 'admin' } }, deniedResponse, () => { nextCalled = true; });
  assert.equal(deniedResponse.statusCode, 403);
  assert.equal(nextCalled, false);
});

test('password-change middleware blocks temporary accounts and permits changed accounts', () => {
  const makeResponse = () => ({
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  });
  const response = makeResponse();
  let nextCalled = false;
  requirePasswordChanged({ auth: { mustChangePassword: true } }, response, () => { nextCalled = true; });
  assert.equal(response.statusCode, 403);
  assert.equal(response.body.code, 'PASSWORD_CHANGE_REQUIRED');
  assert.equal(nextCalled, false);

  requirePasswordChanged({ auth: { mustChangePassword: false } }, makeResponse(), () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});

test('state-changing API requests require an allowed browser Origin', () => {
  const makeResponse = () => ({
    statusCode: 200,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  });
  const allowedOrigin = config.corsOrigins[0];

  let nextCalled = false;
  requireTrustedOriginForMutation({ method: 'GET' }, makeResponse(), () => { nextCalled = true; });
  assert.equal(nextCalled, true);

  const missingOriginResponse = makeResponse();
  nextCalled = false;
  requireTrustedOriginForMutation({ method: 'POST', get: () => undefined }, missingOriginResponse, () => { nextCalled = true; });
  assert.equal(missingOriginResponse.statusCode, 403);
  assert.equal(nextCalled, false);

  const deniedResponse = makeResponse();
  requireTrustedOriginForMutation({ method: 'PATCH', get: () => 'https://untrusted.example' }, deniedResponse, () => { nextCalled = true; });
  assert.equal(deniedResponse.statusCode, 403);

  nextCalled = false;
  requireTrustedOriginForMutation({ method: 'PUT', get: () => allowedOrigin }, makeResponse(), () => { nextCalled = true; });
  assert.equal(nextCalled, true);
});

test('admin input validation requires reasons and rejects invalid values', () => {
  assert.deepEqual(parseParticipationChange({ status: 'not_exhibited', reason: '  absent  ' }), { status: 'not_exhibited', reason: 'absent' });
  assert.throws(() => parseParticipationChange({ status: 'not_exhibited', reason: ' ' }), TypeError);
  assert.equal(parseEvaluationReopen({ reason: ' reopen after review ' }), 'reopen after review');
  assert.throws(() => parseEvaluationReopen({ reason: '' }), TypeError);
  assert.deepEqual(parseScoreCorrection({ score: 10, reason: 'verified correction' }), { score: 10, reason: 'verified correction' });
  assert.throws(() => parseScoreCorrection({ score: 10.1, reason: 'reason' }), TypeError);
  assert.deepEqual(parseAccountCreation({ display_name: ' Judge One ', login_id: ' judge-1 ', role: 'judge', reason: 'approved' }), {
    displayName: 'Judge One', loginId: 'judge-1', role: 'judge', reason: 'approved',
  });
  assert.throws(() => parseAccountCreation({ display_name: 'President', login_id: 'p', role: 'super_admin', reason: 'x' }), TypeError);
  assert.deepEqual(parseAccountRoleChange({ role: 'admin', reason: 'approved' }), { role: 'admin', reason: 'approved' });
  assert.throws(() => parseAccountRoleChange({ role: 'super_admin', reason: 'approved' }), TypeError);
  assert.deepEqual(parseAccountActiveChange({ is_active: false, reason: 'left role' }), { isActive: false, reason: 'left role' });
  assert.throws(() => parseAccountActiveChange({ is_active: 'false', reason: 'left role' }), TypeError);
});

test('reset requests require exact preview counts, backup confirmation, reason, and environment phrase', () => {
  const expectedCounts = {
    evaluation_score_rows: 10,
    evaluations: 2,
    judge_sets_to_reopen: 1,
    project_members: 0,
    projects: 0,
    category_assignments: 0,
  };
  const testingRequest = {
    reason: 'Remove local evaluation test data before the event.',
    confirmation: 'RESET TEST EVALUATIONS',
    backup_verified: true,
    expected_counts: expectedCounts,
  };
  assert.equal(parseResetRequest(testingRequest, 'test_evaluations', 'testing').expectedCounts, expectedCounts);
  assert.throws(() => parseResetRequest({ ...testingRequest, backup_verified: false }, 'test_evaluations', 'testing'), TypeError);
  assert.throws(() => parseResetRequest({ ...testingRequest, expected_counts: { ...expectedCounts, extra: 0 } }, 'test_evaluations', 'testing'), TypeError);
  assert.throws(() => parseResetRequest({ ...testingRequest, confirmation: 'RESET TEST EVALUATIONS' }, 'test_evaluations', 'live_event'), TypeError);
  assert.doesNotThrow(() => parseResetRequest({
    ...testingRequest,
    confirmation: 'AUTHORIZE LIVE EVENT EVALUATION RESET',
  }, 'test_evaluations', 'live_event'));
  const fullCounts = {
    ...expectedCounts,
    project_members: 4,
    projects: 2,
    category_assignments: 12,
  };
  assert.doesNotThrow(() => parseResetRequest({
    ...testingRequest,
    confirmation: 'RESET ALL EVENT DATA',
    expected_counts: fullCounts,
  }, 'full_event_data', 'testing'));
  assert.throws(() => parseResetRequest({
    ...testingRequest,
    confirmation: 'RESET ALL EVENT DATA',
    expected_counts: { ...fullCounts, projects: -1 },
  }, 'full_event_data', 'testing'), TypeError);
});

test('reset APIs require the super_admin role rather than teacher admin or judge', () => {
  const makeResponse = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; }, json() {} });
  const onlySuperAdmin = requireRole('super_admin');
  for (const role of ['judge', 'admin']) {
    const response = makeResponse();
    let next = false;
    onlySuperAdmin({ auth: { role } }, response, () => { next = true; });
    assert.equal(response.statusCode, 403);
    assert.equal(next, false);
  }
  let next = false;
  onlySuperAdmin({ auth: { role: 'super_admin' } }, makeResponse(), () => { next = true; });
  assert.equal(next, true);
});
