import mongoose from 'mongoose';
import { logger } from './logger.js';

// Defence in depth against query-selector injection (inputs are also schema-validated).
mongoose.set('sanitizeFilter', true);

export async function connectDb(uri, { retries = 5, delayMs = 2000, timeoutMs = 10000 } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      await mongoose.connect(uri, { serverSelectionTimeoutMS: timeoutMs });
      logger.info('MongoDB connected');
      return;
    } catch (err) {
      await mongoose.disconnect().catch(() => {});
      if (attempt >= retries) throw err;
      logger.warn({ attempt, err: err.message }, 'MongoDB connection failed, retrying');
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}
