import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { config } from '../config.js';
import { pool } from '../db/pool.js';

export function hashSessionToken(token) {
  return createHash('sha256').update(token, 'utf8').digest();
}

export function createSessionToken() {
  return randomBytes(32).toString('base64url');
}

export async function createSessionForCredential(credential) {
  const token = createSessionToken();
  const tokenHash = hashSessionToken(token);
  const sessionId = randomUUID();
  const expiresAt = new Date(Date.now() + config.sessionTtlHours * 60 * 60 * 1000);
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    await client.query(
      `SELECT pg_catalog.set_config('app.user_id', $1, TRUE),
              pg_catalog.set_config('app.role', $2, TRUE)`,
      [credential.user_id, credential.role_key],
    );
    await client.query(
      'SELECT public.create_current_user_session($1::uuid, $2::bytea, $3::timestamptz)',
      [sessionId, tokenHash, expiresAt],
    );
    await client.query('COMMIT');
    return { token, expiresAt };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function withResolvedSession(tokenHash, operation) {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `SELECT session_id, user_id, role_key, must_change_password
         FROM public.resolve_app_session($1::bytea)`,
      [tokenHash],
    );
    if (rows.length !== 1) throw new Error('Session could not be resolved.');

    const result = await operation(client, rows[0]);
    await client.query('COMMIT');
    return { user: rows[0], result };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
