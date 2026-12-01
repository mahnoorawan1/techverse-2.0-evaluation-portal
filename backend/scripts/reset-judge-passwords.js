// Replaces the temporary passwords of judge accounts in ONE atomic transaction
// and writes the new, unique passwords to a private file outside the repository.
//
// Usage:  node scripts/reset-judge-passwords.js            (judges still on a temporary password)
//         node scripts/reset-judge-passwords.js --all      (every active judge, including ones already changed)
//
// Uses EVENT_SETUP_DATABASE_URL (a login that can SET ROLE techverse_owner).
// The users_password_self_change_trg trigger only accepts a password change when
// app.user_id/app.role identify that same judge, so the context is set per judge
// before each UPDATE. The trigger also clears must_change_password, stamps
// password_changed_at and revokes that judge's open sessions.
import 'dotenv/config';
import argon2 from 'argon2';
import { randomInt } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile, chmod, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { resolveCredentialDirectory } from '../src/data/event-setup-safety.js';

const includeAlreadyChanged = process.argv.includes('--all');
const setupDatabaseUrl = process.env.EVENT_SETUP_DATABASE_URL;
if (!setupDatabaseUrl) throw new Error('Set EVENT_SETUP_DATABASE_URL in backend/.env.');

// No look-alike characters (0/O, 1/l/I) so judges can type them reliably.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
function generatePassword(length = 16) {
  let value = '';
  for (let i = 0; i < length; i += 1) value += ALPHABET[randomInt(ALPHABET.length)];
  return value;
}

async function lockDownPath(targetPath, isDirectory) {
  if (process.platform === 'win32') {
    const account = execFileSync('whoami', [], { encoding: 'utf8' }).trim();
    execFileSync('icacls', [targetPath, '/inheritance:r', '/grant:r',
      `${account}:${isDirectory ? '(OI)(CI)' : ''}F`], { stdio: 'ignore' });
  } else {
    await chmod(targetPath, isDirectory ? 0o700 : 0o600);
  }
}

async function writeCredentialFile(accounts) {
  const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  const directory = resolveCredentialDirectory({
    configuredDirectory: process.env.EVENT_SETUP_CREDENTIALS_DIR, projectRoot,
  });
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const safeDirectory = resolveCredentialDirectory({
    configuredDirectory: await realpath(directory), projectRoot: await realpath(projectRoot),
  });
  await lockDownPath(safeDirectory, true);
  const target = path.join(safeDirectory,
    `techverse-2.0-judge-passwords-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  await writeFile(target, `${JSON.stringify({ generatedAt: new Date().toISOString(), accounts }, null, 2)}\n`,
    { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  await lockDownPath(target, false);
  return target;
}

const client = new pg.Client({ connectionString: setupDatabaseUrl, connectionTimeoutMillis: 10_000,
  application_name: 'techverse-judge-password-reset' });
let credentialFile;
let transactionOpen = false;

try {
  await client.connect();
  await client.query('BEGIN');
  transactionOpen = true;
  await client.query('SET LOCAL ROLE techverse_owner');

  const { rows: judges } = await client.query(`
    SELECT u.user_id, u.login_id, u.display_name
      FROM public.users AS u
      JOIN public.roles AS r ON r.role_id = u.role_id
     WHERE r.role_key = 'judge' AND u.is_active
       AND ($1::boolean OR u.must_change_password)
     ORDER BY u.login_id
     FOR UPDATE OF u`, [includeAlreadyChanged]);
  if (judges.length === 0) throw new Error('No judge accounts matched; nothing was changed.');

  const used = new Set();
  const accounts = [];
  for (const judge of judges) {
    let password;
    do { password = generatePassword(); } while (used.has(password));
    used.add(password);
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });

    await client.query(
      `SELECT pg_catalog.set_config('app.user_id', $1, TRUE),
              pg_catalog.set_config('app.role', 'judge', TRUE)`,
      [judge.user_id],
    );
    const result = await client.query(
      'UPDATE public.users SET password_hash = $2::text WHERE user_id = $1::uuid',
      [judge.user_id, passwordHash],
    );
    if (result.rowCount !== 1) throw new Error(`Password update did not apply to ${judge.login_id}.`);
    accounts.push({ displayName: judge.display_name, loginId: judge.login_id, password });
  }
  if (new Set(accounts.map((a) => a.password)).size !== accounts.length) {
    throw new Error('Generated passwords were not unique; nothing was changed.');
  }

  // Write the file first: if it cannot be saved, the transaction rolls back.
  credentialFile = await writeCredentialFile(accounts);
  await client.query('COMMIT');
  transactionOpen = false;

  console.log(`Updated ${accounts.length} judge password(s) in one transaction:`);
  for (const a of accounts) console.log(`  - ${a.loginId}`);
  console.log(`Unique passwords saved to: ${credentialFile}`);
} catch (error) {
  if (transactionOpen) await client.query('ROLLBACK').catch(() => {});
  if (credentialFile) await rm(credentialFile, { force: true }).catch(() => {});
  console.error(`Password reset stopped; no passwords were changed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
