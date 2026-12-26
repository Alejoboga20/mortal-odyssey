import { z } from 'zod';

/** Body of every failed REST response, except a readiness response reporting 503. */
export const apiErrorSchema = z.object({
  statusCode: z.int().min(400).max(599),
  message: z.string(),
  path: z.string(),
  timestamp: z.iso.datetime(),
});
export type ApiError = z.infer<typeof apiErrorSchema>;
