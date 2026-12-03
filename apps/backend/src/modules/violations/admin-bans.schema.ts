import { z } from 'zod';

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const listViolationsQuerySchema = paginationQuerySchema.extend({
  sessionId: z.string().trim().min(1).optional(),
  reasonCode: z.enum(['OUTSIDE_APPROVED_AREA']).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export const banIdParamsSchema = z.object({
  id: z.string().trim().min(1),
});

export const revokeBanBodySchema = z.object({
  reason: z.string().trim().min(3, 'Revocation reason must be at least 3 characters.').max(250),
});
