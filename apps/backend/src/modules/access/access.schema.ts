import { z } from 'zod';

/**
 * Schema for POST /api/access/verify-location.
 * Only accepts raw sensor readings; ignores any frontend-supplied
 * stationId, lineId, or isInsideMetro flags.
 */
export const verifyLocationBodySchema = z.object({
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  accuracy: z.number().finite().min(0),
  timestamp: z.number().finite().positive(),
});

export type VerifyLocationBody = z.infer<typeof verifyLocationBodySchema>;

export const reportLocationLostBodySchema = z.object({
  reason: z.enum([
    'PERMISSION_DENIED',
    'POSITION_UNAVAILABLE',
    'TIMEOUT',
    'GPS_STALE',
    'UNSUPPORTED',
  ]),
});

export type ReportLocationLostBody = z.infer<typeof reportLocationLostBodySchema>;
