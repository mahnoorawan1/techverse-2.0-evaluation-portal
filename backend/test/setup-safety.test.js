import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  assertExistingPresidentIdentity,
  resolveCredentialDirectory,
} from '../src/data/event-setup-safety.js';

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const migrationPath = new URL('../../database/migrations/006_first_super_admin_bootstrap.sql', import.meta.url);
const setupScriptPath = new URL('../scripts/setup-event.js', import.meta.url);

test('bootstrap migration permanently claims its marker atomically', async () => {
  const sql = await readFile(migrationPath, 'utf8');
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.first_super_admin_bootstrap_marker\s*\([\s\S]*?marker_key TEXT PRIMARY KEY/);
  assert.match(sql, /ALTER TABLE public\.first_super_admin_bootstrap_marker ENABLE ROW LEVEL SECURITY/);
  assert.match(sql, /ALTER TABLE public\.first_super_admin_bootstrap_marker FORCE ROW LEVEL SECURITY/);
  assert.match(sql, /REVOKE UPDATE, DELETE, TRUNCATE\s+ON TABLE public\.first_super_admin_bootstrap_marker FROM techverse_owner/);
  assert.match(sql, /pg_catalog\.pg_advisory_xact_lock\(74112003\)/);
  assert.match(sql, /INSERT INTO public\.first_super_admin_bootstrap_marker\s*\(marker_key\)[\s\S]*?ON CONFLICT \(marker_key\) DO NOTHING\s*RETURNING marker_key INTO v_marker_key/);
  assert.match(sql, /IF v_marker_key IS NULL THEN[\s\S]*?bootstrap has already completed/);
  assert.ok(sql.indexOf('INSERT INTO public.first_super_admin_bootstrap_marker')
    < sql.indexOf('INSERT INTO public.users'));
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.bootstrap_first_super_admin\([\s\S]*?FROM PUBLIC/);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.bootstrap_first_super_admin\([\s\S]*?FROM techverse_app/);
});

test('existing President identity must match the configured name', () => {
  const existing = { login_id: 'tv2-president', display_name: 'Dr. Event President' };
  assert.doesNotThrow(() => assertExistingPresidentIdentity(existing, 'Dr. Event President'));
  assert.throws(
    () => assertExistingPresidentIdentity(existing, 'Different Person'),
    /does not match PRESIDENT_DISPLAY_NAME/,
  );
  assert.doesNotThrow(() => assertExistingPresidentIdentity(existing, undefined));
});

test('credential path resolver rejects repository paths after mixed-separator normalization', () => {
  const winRoot = 'C:\\workspace\\TechVerse';
  const winCwd = `${winRoot}\\backend`;
  for (const configuredDirectory of [
    `${winRoot}\\private-output`,
    '..\\docs/..\\private-output',
    '.\\temporary/..\\credential-output',
  ]) {
    assert.throws(() => resolveCredentialDirectory({
      configuredDirectory,
      projectRoot: winRoot,
      currentDirectory: winCwd,
      platform: 'win32',
    }), /outside the project repository/);
  }
});

test('credential path resolver returns absolute external paths and keeps the default external', () => {
  const winRoot = 'C:\\workspace\\TechVerse';
  const external = resolveCredentialDirectory({
    configuredDirectory: '..\\private/credentials',
    projectRoot: winRoot,
    currentDirectory: 'C:\\workspace\\tools',
    platform: 'win32',
  });
  assert.equal(external, 'C:\\workspace\\private\\credentials');

  const defaultDirectory = resolveCredentialDirectory({
    projectRoot: winRoot,
    currentDirectory: `${winRoot}\\backend`,
    localAppData: 'C:\\Users\\tester\\AppData\\Local',
    platform: 'win32',
  });
  assert.equal(path.win32.isAbsolute(defaultDirectory), true);
  assert.ok(!defaultDirectory.toLowerCase().startsWith(winRoot.toLowerCase()));

  assert.equal(path.isAbsolute(resolveCredentialDirectory({
    projectRoot,
    localAppData: undefined,
    homeDirectory: path.dirname(projectRoot),
    platform: process.platform,
  })), true);
});

test('event setup logs paths and status, never credential values', async () => {
  const script = await readFile(setupScriptPath, 'utf8');
  const logCalls = script.split('\n').filter((line) => /console\.(?:log|error)\(/.test(line));
  assert.ok(logCalls.length > 0);
  assert.ok(logCalls.every((line) => !/(newCredentials|tempPassword|temporaryPassword|passwordHash)/.test(line)));
  assert.match(script, /process\.env\.EVENT_SETUP_DATABASE_URL/);
  assert.doesNotMatch(script, /process\.env\.DATABASE_URL/);
  assert.match(script, /resolveCredentialDirectory\(/);
});
