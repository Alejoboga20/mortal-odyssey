import { z } from 'zod';

/** `GET /api/health`: the backend process is running. */
export const livenessResponseSchema = z.object({
  status: z.literal('ok'),
  timestamp: z.iso.datetime(),
});
export type LivenessResponse = z.infer<typeof livenessResponseSchema>;

export const dependencyStatusSchema = z.enum(['up', 'down']);
export type DependencyStatus = z.infer<typeof dependencyStatusSchema>;

/** `GET /api/health/ready`: sent with 200 when ready and 503 when not. */
export const readinessResponseSchema = z.object({
  status: z.enum(['ready', 'not_ready']),
  timestamp: z.iso.datetime(),
  dependencies: z.object({ database: dependencyStatusSchema }),
});
export type ReadinessResponse = z.infer<typeof readinessResponseSchema>;
