import { z } from 'zod';

export const createSessionBodySchema = z.object({
  displayName: z.string({
    error: 'Display name must be a string.',
  }),
});

export type CreateSessionBody = z.infer<typeof createSessionBodySchema>;

export const idempotencyKeySchema = z
  .string({
    error: 'Idempotency-Key header is required.',
  })
  .trim()
  .min(8, 'Idempotency-Key must be at least 8 characters.')
  .max(128, 'Idempotency-Key must be at most 128 characters.')
  .regex(/^[A-Za-z0-9_.:-]+$/, 'Idempotency-Key contains unsupported characters.');
