import { z } from 'zod';

const port = z.coerce.number().int().min(1).max(65_535);
const httpUrl = z.url({ protocol: /^https?$/ });

const webEnvSchema = z.object({
  WEB_HOST: z.string().min(1).default('127.0.0.1'),
  WEB_PORT: port.default(5173),
  WEB_ALLOWED_HOSTS: z
    .string()
    .default('')
    .transform((value) =>
      value
        .split(',')
        .map((host) => host.trim())
        .filter(Boolean),
    ),
  SERVER_HOST: z.string().min(1).default('127.0.0.1'),
  SERVER_PORT: port.default(3000),
  VITE_API_URL: z.union([httpUrl, z.string().startsWith('/')]).optional(),
  VITE_SOCKET_URL: z.union([httpUrl, z.literal('')]).optional(),
});

/** Validates the variables used by the Vite servers and by the browser bundle. */
export function parseWebEnv(raw: Record<string, string | undefined>) {
  const result = webEnvSchema.safeParse(raw);
  if (!result.success) {
    const problems = result.error.issues.map(
      (issue) => `  - ${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(
      `Invalid environment variables:\n${problems.join('\n')}\n` +
        'Set them in the shell or in the root .env file (see .env.example).',
    );
  }

  const env = result.data;
  // A wildcard address can be listened on but not connected to.
  const isWildcard = env.SERVER_HOST === '0.0.0.0' || env.SERVER_HOST === '::';
  return {
    host: env.WEB_HOST,
    port: env.WEB_PORT,
    allowedHosts: env.WEB_ALLOWED_HOSTS,
    backendUrl: `http://${isWildcard ? '127.0.0.1' : env.SERVER_HOST}:${env.SERVER_PORT}`,
  };
}
