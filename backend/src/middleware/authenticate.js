import { config, sessionCookieOptions } from '../config.js';
import { hashSessionToken, withResolvedSession } from '../auth/session.js';

function clearSessionCookie(response) {
  response.clearCookie(config.cookieName, sessionCookieOptions);
}

export async function authenticate(request, response, next) {
  const token = request.cookies?.[config.cookieName];
  if (!token || token.length > 128) {
    clearSessionCookie(response);
    return response.status(401).json({ error: 'Authentication required.' });
  }

  try {
    const { user } = await withResolvedSession(hashSessionToken(token), async (client, session) => {
      await client.query(
        `UPDATE public.user_sessions
            SET last_seen_at = CURRENT_TIMESTAMP
          WHERE session_id = $1::uuid
            AND user_id = $2::uuid
            AND revoked_at IS NULL
            -- Parallel requests race on this row; the session trigger rejects a
            -- timestamp that moves backwards. Only move it forward (re-checked
            -- after the row lock), and at most once a minute.
            AND (last_seen_at IS NULL OR last_seen_at < CURRENT_TIMESTAMP - INTERVAL '1 minute')`,
        [session.session_id, session.user_id],
      );
      return undefined;
    });
    request.auth = Object.freeze({
      userId: user.user_id,
      role: user.role_key,
      mustChangePassword: user.must_change_password,
      sessionId: user.session_id,
    });
    request.sessionTokenHash = hashSessionToken(token);
    return next();
  } catch (error) {
    clearSessionCookie(response);
    if (error.code === 'P0001') {
      return response.status(401).json({ error: 'Authentication required.' });
    }
    return response.status(503).json({ error: 'Authentication service unavailable.' });
  }
}

export function requireRole(...allowedRoles) {
  return (request, response, next) => {
    if (!request.auth) return response.status(401).json({ error: 'Authentication required.' });
    if (!allowedRoles.includes(request.auth.role)) {
      return response.status(403).json({ error: 'You are not authorized to access this resource.' });
    }
    return next();
  };
}

export function requirePasswordChanged(request, response, next) {
  if (!request.auth) return response.status(401).json({ error: 'Authentication required.' });
  if (request.auth.mustChangePassword) {
    return response.status(403).json({
      error: 'Change your temporary password before using this feature.',
      code: 'PASSWORD_CHANGE_REQUIRED',
    });
  }
  return next();
}

export async function runWithAuthenticatedDatabase(request, operation) {
  if (!request.sessionTokenHash) throw new Error('Authenticated session token is missing.');
  return withResolvedSession(request.sessionTokenHash, operation);
}
