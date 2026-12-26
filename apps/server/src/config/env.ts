import { z } from 'zod';

const port = z.coerce.number().int().min(1).max(65_535);

const originList = z
  .string()
  .transform((value) =>
    value
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  )
  .pipe(
    z.array(
      z
        .url({ protocol: /^https?$/, error: 'must be a comma-separated list of http(s) origins' })
        .refine((origin) => !URL.canParse(origin) || new URL(origin).origin === origin, {
          error: 'must contain origins only, without a path or trailing slash',
        }),
    ),
  );

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  SERVER_HOST: z.string().min(1).default('127.0.0.1'),
  SERVER_PORT: port.default(3000),
  CORS_ORIGINS: originList.default([]),
  DATABASE_URL: z.url({
    protocol: /^postgres(ql)?$/,
    error: 'is required and must look like postgresql://user:password@host:port/database',
  }),
});
export type Env = z.infer<typeof envSchema>;

/**
 * Validates the environment, reporting every problem at once.
 * Received values are never included in the message, since they may be secrets.
 */
export function validateEnv(raw: Record<string, unknown>): Env {
  const result = envSchema.safeParse(raw);
  if (result.success) return result.data;

  const problems = result.error.issues.map(
    (issue) => `  - ${issue.path.join('.')}: ${issue.message}`,
  );
  throw new Error(
    `Invalid environment variables:\n${problems.join('\n')}\n` +
      'Set them in the shell or in the root .env file (see .env.example).',
  );
}
