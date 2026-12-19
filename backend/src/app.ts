import cors from 'cors';
import express, { Express } from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import rootRouter from './routes';

/** Creates and configures the Express application instance. */
export const createApp = (): Express => {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigin === '*' ? true : env.corsOrigin.split(',').map((o) => o.trim()),
    }),
  );
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  app.use(rootRouter);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};

