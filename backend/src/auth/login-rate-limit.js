import { ipKeyGenerator, rateLimit } from 'express-rate-limit';

// Many judges sign in from one venue Wi-Fi, which usually shares ONE public IP.
// Limiting by IP alone would lock everyone out after a handful of sign-ins, so:
//  - per account: attempts are counted per (client IP + normalised login ID);
//  - per network: a much higher cap per IP still stops spraying many accounts.
const WINDOW_MS = 15 * 60 * 1000;

export const PER_ACCOUNT_LOGIN_LIMIT = 10;
export const PER_NETWORK_LOGIN_LIMIT = 200;
export const PER_ACCOUNT_PASSWORD_CHANGE_LIMIT = 5;

export function normalisedLoginId(body) {
  const value = body?.login_id;
  return typeof value === 'string' ? value.trim().toLowerCase().slice(0, 80) : '';
}

export function accountAttemptKey(request) {
  return `${ipKeyGenerator(request.ip)}|${normalisedLoginId(request.body)}`;
}

const common = { windowMs: WINDOW_MS, standardHeaders: 'draft-8', legacyHeaders: false };

export function createLoginLimiters(message) {
  return [
    rateLimit({ ...common, limit: PER_NETWORK_LOGIN_LIMIT, message }),
    rateLimit({ ...common, limit: PER_ACCOUNT_LOGIN_LIMIT, keyGenerator: accountAttemptKey, message }),
  ];
}

export function createPasswordChangeLimiter(message) {
  return rateLimit({ ...common, limit: PER_ACCOUNT_PASSWORD_CHANGE_LIMIT, keyGenerator: accountAttemptKey, message });
}
