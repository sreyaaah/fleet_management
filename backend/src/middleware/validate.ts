import { NextFunction, Request, Response } from 'express';
import { ZodType } from 'zod';

/** Validates req.body using a Zod schema and replaces req.body with the parsed output. */
export const validateBody = <T>(schema: ZodType<T>) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.parse(req.body);
    req.body = parsed;
    next();
  };
};
