// Gives teacher-admin accounts new permanent passwords in ONE atomic transaction
// (same mechanism as reset-judge-passwords.js) and appends them to an existing
// private credential file, e.g. the judge password file.
//
// Usage: node scripts/reset-staff-passwords.js <credential-file.json> <login_id> [<login_id> ...]
// Uses EVENT_SETUP_DATABASE_URL (a login that can SET ROLE techverse_owner).
// users_password_self_change_trg only accepts a change when app.user_id/app.role
// identify that same account, so the context is set per account before each UPDATE.
// The trigger clears must_change_password and revokes that account's open sessions.
import 'dotenv/config';
import argon2 from 'argon2';
import { randomInt } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pg from 'pg';

const [credentialFile, ...loginIds] = process.argv.slice(2);
if (!credentialFile || loginIds.length === 0) throw new Error('Usage: reset-staff-passwords.js <credential-file.json> <login_id> ...');
if (!path.isAbsolute(credentialFile)) throw new Error('Pass the credential file as an absolute path.');
if (!process.env.EVENT_SETUP_DATABASE_URL) throw new Error('Set EVENT_SETUP_DATABASE_URL in backend/.env.');

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const generatePassword = (length = 16) => Array.from({ length }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');

const originalText = await readFile(credentialFile, 'utf8');
const fileData = JSON.parse(originalText);
if (!Array.isArray(fileData.accounts)) throw new Error('Credential file has no "accounts" list.');

const client = new pg.Client({ connectionString: process.env.EVENT_SETUP_DATABASE_URL,
  connectionTimeoutMillis: 10_000, application_name: 'techverse-staff-password-reset' });
let transactionOpen = false;
let fileWritten = false;

try {
  await client.connect();
  await client.query('BEGIN');
  transactionOpen = true;
  await client.query('SET LOCAL ROLE techverse_owner');

  const { rows: staff } = await client.query(`
    SELECT u.user_id, u.login_id, u.display_name, r.role_key
      FROM public.users AS u JOIN public.roles AS r ON r.role_id = u.role_id
     WHERE u.login_id = ANY($1::text[]) AND u.is_active
     ORDER BY u.login_id
     FOR UPDATE OF u`, [loginIds]);
  if (staff.length !== loginIds.length) throw new Error('Not every login ID matched an active account; nothing was changed.');
  if (staff.some((s) => s.role_key !== 'admin')) throw new Error('Only teacher admin (admin role) accounts may be reset with this script.');

  // Unique against each other AND against every password already in the file.
  const used = new Set(fileData.accounts.map((a) => a.password).filter(Boolean));
  const updated = [];
  for (const account of staff) {
    let password;
    do { password = generatePassword(); } while (used.has(password));
    used.add(password);
    await client.query(
      `SELECT pg_catalog.set_config('app.user_id', $1, TRUE), pg_catalog.set_config('app.role', $2, TRUE)`,
      [account.user_id, account.role_key],
    );
    const result = await client.query('UPDATE public.users SET password_hash = $2::text WHERE user_id = $1::uuid',
      [account.user_id, await argon2.hash(password, { type: argon2.argon2id })]);
    if (result.rowCount !== 1) throw new Error(`Password update did not apply to ${account.login_id}.`);
    updated.push({ displayName: account.display_name, loginId: account.login_id, password, role: 'admin' });
  }

  // Replace any earlier entry for the same login, then append. Written before COMMIT.
  fileData.accounts = fileData.accounts.filter((a) => !loginIds.includes(a.loginId)).concat(updated);
  fileData.updatedAt = new Date().toISOString();
  await writeFile(credentialFile, `${JSON.stringify(fileData, null, 2)}\n`, 'utf8');
  fileWritten = true;

  await client.query('COMMIT');
  transactionOpen = false;
  console.log(`Updated ${updated.length} teacher admin password(s) in one transaction:`);
  for (const a of updated) console.log(`  - ${a.loginId}`);
  console.log(`Saved to: ${credentialFile} (now ${fileData.accounts.length} accounts)`);
} catch (error) {
  if (transactionOpen) await client.query('ROLLBACK').catch(() => {});
  if (fileWritten) await writeFile(credentialFile, originalText, 'utf8').catch(() => {});
  console.error(`Staff password reset stopped; no passwords were changed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
