import { createApp } from './app';
import { env } from './config/env';
import { prisma } from './config/prisma';

const app = createApp();

const server = app.listen(env.port, () => {
  console.log(
    `[fleet-management-backend] listening on http://localhost:${env.port} (${env.nodeEnv})`,
  );
});

const shutdown = (signal: string): void => {
  console.log(`[fleet-management-backend] received ${signal}, shutting down...`);
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
