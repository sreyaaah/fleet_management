import { Router } from 'express';
import healthRouter from './health.routes';

const rootRouter = Router();
const v1Router = Router();

rootRouter.use('/health', healthRouter);

// Versioned API namespace reserved for domain routes in subsequent steps.
v1Router.use('/health', healthRouter);
rootRouter.use('/api/v1', v1Router);

export default rootRouter;

