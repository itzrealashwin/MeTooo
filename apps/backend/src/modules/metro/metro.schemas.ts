import { z } from 'zod';

export const listStationsQuerySchema = z.object({
  q: z.string().trim().max(100).optional(),
  line: z.enum(['PURPLE', 'AQUA', 'PINK']).optional(),
});

export const routePreviewQuerySchema = z
  .object({
    from: z.string().trim().min(1, 'from stationId is required'),
    to: z.string().trim().min(1, 'to stationId is required'),
  })
  .refine((data) => data.from !== data.to, {
    message: 'Boarding and destination stations must be different',
    path: ['to'],
  });
