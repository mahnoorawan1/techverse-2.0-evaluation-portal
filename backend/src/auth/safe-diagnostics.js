const secretPatterns = [
  { pattern: /postgres(?:ql)?:\/\/[^\s'"<>]+/gi, replacement: '[redacted-database-url]' },
  { pattern: /\$(?:argon2id|argon2i|argon2d)\$[^\s'"<>]+/gi, replacement: '[redacted-password-hash]' },
  {
    pattern: /\b(password|passwd|pwd|token|cookie|secret|credential|database_url)\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
    replacement: '$1=[redacted]',
  },
  { pattern: /\b[A-Za-z0-9_-]{43}\b/g, replacement: '[redacted-session-token]' },
  { pattern: /\\x[0-9a-f]{64}\b/gi, replacement: '[redacted-token-digest]' },
];

function safeErrorCode(code) {
  return typeof code === 'string' && /^[A-Z0-9_]{1,32}$/.test(code) ? code : undefined;
}

function safeErrorMessage(message) {
  if (typeof message !== 'string') return undefined;
  let safe = message.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  for (const { pattern, replacement } of secretPatterns) {
    safe = safe.replace(pattern, replacement);
  }
  return safe ? safe.slice(0, 400) : undefined;
}

export function buildAuthDiagnostic(stage, error) {
  const diagnostic = { event: 'authentication_failure', stage };
  const code = safeErrorCode(error?.code);
  const message = safeErrorMessage(error?.message);
  if (code) diagnostic.databaseErrorCode = code;
  if (message) diagnostic.databaseErrorMessage = message;
  return diagnostic;
}

export function logAuthFailure(stage, error, level = 'error') {
  const write = level === 'warn' ? console.warn : console.error;
  write(JSON.stringify(buildAuthDiagnostic(stage, error)));
}
