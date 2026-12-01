import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const sql = await readFile(new URL('../../database/migrations/009_super_admin_reset_controls.sql', import.meta.url), 'utf8');
const routes = await readFile(new URL('../src/routes/admin.routes.js', import.meta.url), 'utf8');

test('reset migration is transactional and exposes owner-controlled guarded functions', () => {
  assert.match(sql, /^--[\s\S]*?BEGIN;/);
  assert.match(sql, /SET LOCAL ROLE techverse_owner;/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.preview_super_admin_reset[\s\S]*?SECURITY DEFINER[\s\S]*?SET search_path = pg_catalog, pg_temp/);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.execute_super_admin_reset[\s\S]*?SECURITY DEFINER[\s\S]*?SET search_path = pg_catalog, pg_temp/);
  assert.match(sql, /r\.role_key = 'super_admin'/);
  assert.match(sql, /REVOKE DELETE, TRUNCATE[\s\S]*FROM techverse_app, PUBLIC/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.execute_super_admin_reset[\s\S]*?FROM PUBLIC/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.execute_super_admin_reset[\s\S]*?TO techverse_app/);
  assert.match(sql, /COMMIT;\s*$/);
});

test('reset SQL preserves immutable audit/submission history and has no truncate path', () => {
  assert.doesNotMatch(sql, /\bTRUNCATE\s+(?:TABLE|CASCADE)\b/i);
  assert.doesNotMatch(sql, /DELETE\s+FROM\s+public\.audit_log_entries/i);
  assert.doesNotMatch(sql, /DELETE\s+FROM\s+public\.judge_evaluation_submission_history/i);
  assert.doesNotMatch(sql, /DELETE\s+FROM\s+public\.(users|roles|categories|rubrics|rubric_criteria|rubric_levels|audit_log_entries)\b/i);
  assert.match(sql, /submissionHistoryPreserved', TRUE/);
  assert.match(sql, /auditHistoryPreserved', TRUE/);
  assert.match(sql, /DELETE FROM public\.evaluation_scores;[\s\S]*DELETE FROM public\.evaluations;/);
  assert.match(sql, /LOCK TABLE public\.judge_evaluation_sets, public\.evaluations, public\.evaluation_scores/);
  assert.match(sql, /IF p_scope = 'full_event_data' THEN[\s\S]*DELETE FROM public\.project_members;[\s\S]*DELETE FROM public\.projects;[\s\S]*DELETE FROM public\.judge_category_assignments;/);
});

test('reset routes are mounted behind authenticated admin middleware and super-admin guards', () => {
  assert.match(routes, /router\.use\(authenticate, requireRole\('admin', 'super_admin'\), requirePasswordChanged\)/);
  assert.match(routes, /router\.get\('\/super-admin\/system-status', requireRole\('super_admin'\)/);
  assert.match(routes, /router\.get\('\/super-admin\/reset\/:scope\/preview', requireRole\('super_admin'\)/);
  assert.match(routes, /router\.post\('\/super-admin\/reset\/:scope', requireRole\('super_admin'\)/);
  assert.match(routes, /config\.portalEventMode === 'testing' \? config\.allowTestEventResets : config\.allowLiveEventResets/);
});
