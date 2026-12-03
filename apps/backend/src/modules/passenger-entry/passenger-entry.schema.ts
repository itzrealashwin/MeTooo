import { z } from 'zod';

/**
 * Request schema for Submodule 1A display-name validation.
 * Strips unknown properties (e.g., any client-supplied roomId) so downstream
 * logic never trusts client-provided room assignments.
 */
export const validateDisplayNameBodySchema = z.object({
  displayName: z.string({
    error: 'Display name must be a string.',
  }),
});

export type ValidateDisplayNameBody = z.infer<typeof validateDisplayNameBodySchema>;
