import dns from 'node:dns';
dns.setServers(['8.8.8.8', '1.1.1.1']);
import mongoose from 'mongoose';
import { app } from './app.js';
import { connectDb } from './config/db.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { startJobs } from './jobs/escalation.js';
import { ensureDefaultCategories } from './services/category.service.js';

try {
  await connectDb(env.MONGODB_URI);
} catch (err) {
  logger.fatal({ err: err.message }, 'Could not connect to MongoDB. Check MONGODB_URI and your Atlas IP access list.');
  process.exit(1);
}

await ensureDefaultCategories();

const server = app.listen(env.PORT, () => logger.info(`CivicLoop API listening on port ${env.PORT}`));

const stopJobs = startJobs();

function shutdown(signal) {
  stopJobs();
  logger.info(`${signal} received, shutting down`);
  const force = setTimeout(() => process.exit(1), 10_000);
  force.unref();
  server.close(async () => {
    await mongoose.disconnect();
    process.exit(0);
  });
  server.closeIdleConnections();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
