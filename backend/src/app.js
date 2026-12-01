import cors from 'cors';
import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { pool } from './db/pool.js';
import authRoutes from './routes/auth.routes.js';
import publicRoutes from './routes/public.routes.js';
import adminRoutes from './routes/admin.routes.js';
import judgeRoutes from './routes/judge.routes.js';
import { requireTrustedOriginForMutation } from './middleware/origin.js';

export const app = express();

app.disable('x-powered-by');
if (config.trustProxyHops > 0) app.set('trust proxy', config.trustProxyHops);

app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    if (!origin || config.corsOrigins.includes(origin)) return callback(null, true);
    const error = new Error('Request origin is not allowed.');
    error.code = 'ORIGIN_NOT_ALLOWED';
    return callback(error);
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type'],
  maxAge: 600,
}));
app.use(express.json({ limit: '10kb', strict: true }));
app.use(cookieParser());
app.use('/api', requireTrustedOriginForMutation);

app.get('/api/health', async (_request, response) => {
  try {
    await pool.query('SELECT 1');
    return response.status(200).json({ status: 'ok', database: 'ok' });
  } catch {
    return response.status(503).json({ status: 'unavailable', database: 'unavailable' });
  }
});

app.use('/api/auth', authRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/judge', judgeRoutes);
app.use('/api/admin', adminRoutes);

app.use((_request, response) => {
  response.status(404).json({ error: 'Not found.' });
});

app.use((error, _request, response, _next) => {
  if (response.headersSent) return;
  if (error.code === 'ORIGIN_NOT_ALLOWED') {
    return response.status(403).json({ error: 'Request origin is not allowed.' });
  }
  const status = error.type === 'entity.too.large' ? 413 : 400;
  return response.status(status).json({ error: status === 413 ? 'Request body is too large.' : 'Invalid request.' });
});
