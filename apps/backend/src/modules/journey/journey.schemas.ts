import { z } from 'zod';

export const createJourneyBodySchema = z
  .object({
    fromStationId: z.string().trim().min(1, 'fromStationId is required'),
    toStationId: z.string().trim().min(1, 'toStationId is required'),
  })
  .refine((data) => data.fromStationId !== data.toStationId, {
    message: 'Boarding and destination stations must be different',
    path: ['toStationId'],
  });

export const journeyIdParamsSchema = z.object({
  id: z.string().trim().min(1, 'Journey ID is required'),
});

export const devSimulateTrainMatchBodySchema = z.object({
  legIndex: z.coerce.number().int().min(0).optional(),
  trainId: z.string().trim().min(1).default('TR-101'),
});

export const devSimulateInterchangeBodySchema = z.object({
  legIndex: z.coerce.number().int().min(0).optional(),
});
