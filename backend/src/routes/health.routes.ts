import { Request, Response, Router } from 'express';
import { env } from '../config/env';
import { prisma } from '../config/prisma';

const healthRouter = Router();

healthRouter.get('/', async (_req: Request, res: Response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.status(200).json({
      status: 'ok',
      service: 'fleet-management-backend',
      environment: env.nodeEnv,
      database: 'connected',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    });
  } catch (err) {
    console.error('[HealthCheck] Database connectivity check failed:', err);
    res.status(503).json({
      status: 'degraded',
      service: 'fleet-management-backend',
      environment: env.nodeEnv,
      database: 'disconnected',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
    });
  }
});

export default healthRouter;
