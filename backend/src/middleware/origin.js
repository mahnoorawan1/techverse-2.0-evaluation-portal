import { config } from '../config.js';

export function requireTrustedOrigin(request, response, next) {
  const origin = request.get('origin');
  if (!origin || !config.corsOrigins.includes(origin)) {
    return response.status(403).json({ error: 'Request origin is not allowed.' });
  }
  return next();
}

export function requireTrustedOriginForMutation(request, response, next) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method)) return next();
  return requireTrustedOrigin(request, response, next);
}
