import { Router } from 'express';
import argon2 from 'argon2';
import { rateLimit } from 'express-rate-limit';
import { config, sessionCookieOptions } from '../config.js';
import { pool } from '../db/pool.js';
import { verifyPassword } from '../auth/passwords.js';
import { createSessionForCredential, hashSessionToken } from '../auth/session.js';
import { logAuthFailure } from '../auth/safe-diagnostics.js';
import { authenticate, runWithAuthenticatedDatabase } from '../middleware/authenticate.js';
import { requireTrustedOrigin } from '../middleware/origin.js';

const router = Router();
const invalidCredentials = { error: 'Invalid username or password.' };

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: invalidCredentials,
});

const passwordChangeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Password service temporarily unavailable.' },
});

router.post('/login', requireTrustedOrigin, loginLimiter, async (request, response) => {
  const { login_id: loginId, password } = request.body ?? {};
  if (typeof loginId !== 'string'
      || loginId.trim().length < 1
      || loginId.trim().length > 80
      || typeof password !== 'string'
      || Buffer.byteLength(password, 'utf8') > 1024) {
    await verifyPassword(null, typeof password === 'string' ? password : '');
    return response.status(401).json(invalidCredentials);
  }

  let credential;
  try {
    const result = await pool.query(
      `SELECT user_id, role_key, password_hash, must_change_password
         FROM public.lookup_app_login_credential($1::text)`,
      [loginId.trim()],
    );
    credential = result.rows.length === 1 ? result.rows[0] : null;
  } catch (error) {
    logAuthFailure('credential_lookup_failed', error);
    return response.status(503).json({ error: 'Authentication service unavailable.' });
  }

  const passwordMatches = await verifyPassword(credential?.password_hash, password);
  if (!credential || !passwordMatches) {
    logAuthFailure('password_verification_failed', undefined, 'warn');
    return response.status(401).json(invalidCredentials);
  }

  let session;
  try {
    session = await createSessionForCredential(credential);
  } catch (error) {
    logAuthFailure('session_creation_failed', error);
    return response.status(503).json({ error: 'Authentication service unavailable.' });
  }

  try {
    response.cookie(config.cookieName, session.token, {
      ...sessionCookieOptions,
      expires: session.expiresAt,
    });
    return response.status(200).json({
      user: {
        id: credential.user_id,
        role: credential.role_key,
        mustChangePassword: credential.must_change_password,
      },
    });
  } catch {
    return response.status(503).json({ error: 'Authentication service unavailable.' });
  }
});

router.post('/logout', requireTrustedOrigin, authenticate, async (request, response) => {
  try {
    await runWithAuthenticatedDatabase(request, async (client, session) => {
      await client.query(
        `UPDATE public.user_sessions
            SET revoked_at = CURRENT_TIMESTAMP
          WHERE session_id = $1::uuid
            AND user_id = $2::uuid
            AND revoked_at IS NULL`,
        [session.session_id, session.user_id],
      );
    });
    response.clearCookie(config.cookieName, sessionCookieOptions);
    return response.status(204).end();
  } catch {
    return response.status(503).json({ error: 'Authentication service unavailable.' });
  }
});

router.get('/me', authenticate, (request, response) => {
  response.json({
    user: {
      id: request.auth.userId,
      role: request.auth.role,
      mustChangePassword: request.auth.mustChangePassword,
    },
  });
});

router.post('/change-password', requireTrustedOrigin, passwordChangeLimiter, authenticate, async (request, response) => {
  const { login_id: loginId, current_password: currentPassword, new_password: newPassword } = request.body ?? {};
  if (typeof loginId !== 'string' || loginId.trim().length < 1 || loginId.trim().length > 80
      || typeof currentPassword !== 'string' || Buffer.byteLength(currentPassword, 'utf8') > 1024
      || typeof newPassword !== 'string' || newPassword.length < 12
      || Buffer.byteLength(newPassword, 'utf8') > 1024) {
    return response.status(400).json({ error: 'Invalid password change request.' });
  }

  try {
    const { result: changed } = await runWithAuthenticatedDatabase(request, async (client, session) => {
      const result = await client.query(
        `SELECT user_id, password_hash
           FROM public.lookup_app_login_credential($1::text)`,
        [loginId.trim()],
      );
      const credential = result.rows.length === 1 ? result.rows[0] : null;
      if (!credential || credential.user_id !== session.user_id
          || !(await verifyPassword(credential.password_hash, currentPassword))
          || currentPassword === newPassword) {
        return false;
      }

      const passwordHash = await argon2.hash(newPassword, { type: argon2.argon2id });
      await client.query(
        'SELECT public.change_current_user_password($1::text)',
        [passwordHash],
      );
      return true;
    });

    if (!changed) return response.status(400).json({ error: 'Password could not be changed. Check the current password and try again.' });
    response.clearCookie(config.cookieName, sessionCookieOptions);
    return response.status(204).end();
  } catch {
    return response.status(503).json({ error: 'Password service unavailable.' });
  }
});

// Exported for tests and future protected handlers; the token digest is never
// returned by any route or written to application logs.
export { hashSessionToken };
export default router;
