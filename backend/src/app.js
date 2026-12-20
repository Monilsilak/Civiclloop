import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { errorHandler, notFound } from './middleware/error.js';
import { apiLimiter } from './middleware/security.js';
import { v1 } from './routes/v1.js';
import { ApiError } from './utils/ApiError.js';

export const app = express();

app.set('trust proxy', env.TRUST_PROXY);
app.use(helmet());
app.use(cors({ origin: env.origins, credentials: true }));
app.use(pinoHttp({ logger }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

if (env.STORAGE_DRIVER === 'local') {
  app.use('/uploads', express.static(env.UPLOAD_DIR, {
    index: false, maxAge: '7d',
    setHeaders: (res) => res.set('Cross-Origin-Resource-Policy', 'cross-origin'),
  }));
}

app.get('/health', (_req, res) => {
  const up = mongoose.connection.readyState === 1;
  res.status(up ? 200 : 503).json({ success: up, data: { status: up ? 'ok' : 'degraded', database: up ? 'up' : 'down' } });
});

app.use('/api', apiLimiter, (_req, _res, next) => {
  // Fail fast instead of letting queries hang while the database is unreachable.
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(503, 'DATABASE_UNAVAILABLE', 'The service is temporarily unavailable. Please try again.');
  }
  next();
});
app.use('/api/v1', v1);
app.use(notFound);
app.use(errorHandler);
