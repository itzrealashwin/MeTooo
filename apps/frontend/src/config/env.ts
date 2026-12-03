import { z } from 'zod';

const frontendEnvSchema = z.object({
  VITE_API_BASE_URL: z
    .string()
    .trim()
    .min(1, 'VITE_API_BASE_URL cannot be empty')
    .refine(
      (value) =>
        value.startsWith('http://') || value.startsWith('https://') || value.startsWith('/'),
      {
        message: 'VITE_API_BASE_URL must start with http://, https://, or /',
      },
    )
    .default('http://localhost:4000/api/v1'),
  VITE_HEARTBEAT_INTERVAL_MS: z.coerce.number().int().min(5_000).max(300_000).default(60_000),
  VITE_LOCATION_CHECK_INTERVAL_MS: z.coerce.number().int().min(5_000).max(300_000).default(20_000),
  VITE_LOCATION_STALE_AFTER_MS: z.coerce.number().int().min(10_000).max(600_000).default(60_000),
  VITE_LOCATION_GRACE_PERIOD_MS: z.coerce.number().int().min(10_000).max(900_000).default(120_000),
});

export type FrontendEnv = z.infer<typeof frontendEnvSchema>;

export function parseFrontendEnv(rawEnv: Record<string, unknown>): FrontendEnv {
  const result = frontendEnvSchema.safeParse(rawEnv);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid frontend environment configuration: ${details}`);
  }

  return result.data;
}

export const env = parseFrontendEnv(import.meta.env);
