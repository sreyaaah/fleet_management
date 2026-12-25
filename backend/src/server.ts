import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { startAlertScheduler } from './services/alert.service';

const app = createApp();
const alertTimer = env.nodeEnv === 'test' ? null : startAlertScheduler();

const server = app.listen(env.port, () => {
  console.log(
    `[fleet-management-backend] listening on http://localhost:${env.port} (${env.nodeEnv})`,
  );
});

const shutdown = (signal: string): void => {
  console.log(`[fleet-management-backend] received ${signal}, shutting down...`);
  if (alertTimer) {
    clearInterval(alertTimer);
  }
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
