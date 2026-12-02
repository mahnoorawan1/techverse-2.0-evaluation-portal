import 'dotenv/config';

function parseBoolean(name, value, fallback) {
  if (value === undefined || value === '') return fallback;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw new Error(`${name} must be true or false`);
}

function parseInteger(name, value, fallback, min, max) {
  if (value === undefined || value === '') return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) {
    throw new Error(`${name} must be an integer from ${min} through ${max}`);
  }
  return number;
}

const nodeEnv = process.env.NODE_ENV || 'development';
const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL must be configured for the restricted runtime login');
}

let databaseUsername;
try {
  const parsedDatabaseUrl = new URL(databaseUrl);
  if (!['postgres:', 'postgresql:'].includes(parsedDatabaseUrl.protocol)) {
    throw new Error('invalid protocol');
  }
  databaseUsername = decodeURIComponent(parsedDatabaseUrl.username);
} catch {
  throw new Error('DATABASE_URL must be a valid PostgreSQL URL');
}

if (!databaseUsername || ['postgres', 'techverse_owner'].includes(databaseUsername.toLowerCase())) {
  throw new Error('DATABASE_URL must use a dedicated runtime login, not postgres or techverse_owner');
}

const cookieSameSite = (process.env.COOKIE_SAME_SITE || 'lax').toLowerCase();
if (!['strict', 'lax', 'none'].includes(cookieSameSite)) {
  throw new Error('COOKIE_SAME_SITE must be strict, lax, or none');
}

const cookieSecure = parseBoolean('COOKIE_SECURE', process.env.COOKIE_SECURE, nodeEnv === 'production');
if (cookieSameSite === 'none' && !cookieSecure) {
  throw new Error('COOKIE_SECURE must be true when COOKIE_SAME_SITE is none');
}
if (nodeEnv === 'production' && !cookieSecure) {
  throw new Error('COOKIE_SECURE must be true in production');
}

const databaseSsl = parseBoolean('DATABASE_SSL', process.env.DATABASE_SSL, nodeEnv === 'production');
if (nodeEnv === 'production' && !databaseSsl) {
  throw new Error('DATABASE_SSL must be true in production');
}

const corsOrigins = (process.env.CORS_ORIGINS || 'http://localhost:5173')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

if (corsOrigins.includes('*')) {
  throw new Error('CORS_ORIGINS cannot contain a wildcard when credentials are enabled');
}
for (const origin of corsOrigins) {
  let normalized;
  try { normalized = new URL(origin).origin; } catch { normalized = null; }
  if (normalized !== origin) {
    throw new Error(`CORS_ORIGINS entry "${origin}" must be an exact origin such as https://portal.example.edu (scheme + host, no path or trailing slash)`);
  }
}

// A bad cookie domain makes every authenticated request fail with "option domain is invalid".
// Leave it empty for a host-only cookie (recommended); otherwise use a bare host name.
const cookieDomain = (process.env.COOKIE_DOMAIN || '').trim() || undefined;
if (cookieDomain && !/^\.?[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/i.test(cookieDomain)) {
  throw new Error(`COOKIE_DOMAIN "${cookieDomain}" is invalid: leave it empty, or use a bare host name without https:// or a path`);
}

const portalEventMode = (process.env.PORTAL_EVENT_MODE || (nodeEnv === 'production' ? 'live_event' : 'testing')).toLowerCase();
if (!['testing', 'live_event'].includes(portalEventMode)) {
  throw new Error('PORTAL_EVENT_MODE must be testing or live_event');
}
const allowLiveEventResets = parseBoolean('ALLOW_LIVE_EVENT_RESETS', process.env.ALLOW_LIVE_EVENT_RESETS, false);
const allowTestEventResets = parseBoolean('ALLOW_TEST_EVENT_RESETS', process.env.ALLOW_TEST_EVENT_RESETS, false);

export const config = Object.freeze({
  nodeEnv,
  port: parseInteger('PORT', process.env.PORT, 3001, 1, 65535),
  databaseUrl,
  databaseSsl,
  poolMax: parseInteger('PG_POOL_MAX', process.env.PG_POOL_MAX, 10, 1, 50),
  sessionTtlHours: parseInteger('SESSION_TTL_HOURS', process.env.SESSION_TTL_HOURS, 8, 1, 72),
  cookieName: process.env.COOKIE_NAME || 'techverse_session',
  cookieSameSite,
  cookieSecure,
  cookieDomain,
  corsOrigins,
  trustProxyHops: parseInteger('TRUST_PROXY_HOPS', process.env.TRUST_PROXY_HOPS, 0, 0, 5),
  portalEventMode,
  allowLiveEventResets,
  allowTestEventResets,
});

export const sessionCookieOptions = Object.freeze({
  httpOnly: true,
  secure: config.cookieSecure,
  sameSite: config.cookieSameSite,
  path: '/api',
  ...(config.cookieDomain ? { domain: config.cookieDomain } : {}),
});
