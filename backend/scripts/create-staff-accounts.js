// Creates teacher-admin (role "admin") staff accounts in ONE atomic transaction,
// through the audited create_application_account() routine attributed to the
// active President (super_admin), and saves the unique temporary passwords to a
// private file outside the repository. Existing accounts are never changed.
//
// Usage: node scripts/create-staff-accounts.js "Full Name" ["Full Name" ...]
// Uses EVENT_SETUP_DATABASE_URL (a login that can SET ROLE techverse_owner).
import 'dotenv/config';
import argon2 from 'argon2';
import { randomInt, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdir, rm, writeFile, chmod, realpath } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { resolveCredentialDirectory } from '../src/data/event-setup-safety.js';

const names = process.argv.slice(2).map((name) => name.trim()).filter(Boolean);
if (names.length === 0) throw new Error('Pass at least one staff display name.');
if (!process.env.EVENT_SETUP_DATABASE_URL) throw new Error('Set EVENT_SETUP_DATABASE_URL in backend/.env.');

const loginIdFor = (name) => `tv2-admin-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const generatePassword = (length = 16) => Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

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
  const directory = resolveCredentialDirectory({ configuredDirectory: process.env.EVENT_SETUP_CREDENTIALS_DIR, projectRoot });
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const safeDirectory = resolveCredentialDirectory({
    configuredDirectory: await realpath(directory), projectRoot: await realpath(projectRoot),
  });
  await lockDownPath(safeDirectory, true);
  const target = path.join(safeDirectory,
    `techverse-2.0-staff-accounts-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  await writeFile(target, `${JSON.stringify({ generatedAt: new Date().toISOString(), accounts }, null, 2)}\n`,
    { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  await lockDownPath(target, false);
  return target;
}

const client = new pg.Client({ connectionString: process.env.EVENT_SETUP_DATABASE_URL,
  connectionTimeoutMillis: 10_000, application_name: 'techverse-staff-accounts' });
let credentialFile;
let transactionOpen = false;

try {
  await client.connect();
  await client.query('BEGIN');
  transactionOpen = true;
  await client.query('SET LOCAL ROLE techverse_owner');

  const { rows: presidents } = await client.query(`
    SELECT u.user_id FROM public.users u JOIN public.roles r ON r.role_id = u.role_id
     WHERE r.role_key = 'super_admin' AND u.is_active`);
  if (presidents.length !== 1) throw new Error('Expected exactly one active super_admin (President).');
  await client.query(
    `SELECT pg_catalog.set_config('app.user_id', $1, TRUE), pg_catalog.set_config('app.role', 'super_admin', TRUE)`,
    [presidents[0].user_id],
  );

  const accounts = [];
  const used = new Set();
  for (const displayName of names) {
    const loginId = loginIdFor(displayName);
    const { rows: existing } = await client.query(
      `SELECT 1 FROM public.users
        WHERE lower(btrim(login_id)) = lower($1) OR lower(btrim(display_name)) = lower($2)`,
      [loginId, displayName],
    );
    if (existing.length) throw new Error(`An account for ${displayName} (${loginId}) already exists; nothing was created.`);

    let password;
    do { password = generatePassword(); } while (used.has(password));
    used.add(password);
    await client.query(
      'SELECT public.create_application_account($1::uuid, $2::text, $3::text, $4::text, $5::text, $6::text)',
      [randomUUID(), 'admin', loginId, await argon2.hash(password, { type: argon2.argon2id }), displayName,
        'TechVerse 2.0 teacher admin (staff) account provisioning.'],
    );
    accounts.push({ role: 'admin', displayName, loginId, temporaryPassword: password, mustChangePasswordAtFirstLogin: true });
  }

  credentialFile = await writeCredentialFile(accounts);
  await client.query('COMMIT');
  transactionOpen = false;
  console.log(`Created ${accounts.length} teacher admin account(s):`);
  for (const a of accounts) console.log(`  - ${a.displayName} -> ${a.loginId}`);
  console.log(`Temporary passwords saved to: ${credentialFile}`);
} catch (error) {
  if (transactionOpen) await client.query('ROLLBACK').catch(() => {});
  if (credentialFile) await rm(credentialFile, { force: true }).catch(() => {});
  console.error(`Staff account creation stopped; nothing was created: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
