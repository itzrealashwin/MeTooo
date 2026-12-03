import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { MetroLineId } from './metro-geodata.js';
import type {
  VerificationReasonCode,
  VerificationType,
} from './metro-presence-verification.service.js';

export type LocationEventResultCode =
  | VerificationReasonCode
  | 'GPS_PERMISSION_DENIED'
  | 'GPS_UNAVAILABLE'
  | 'GPS_TIMEOUT'
  | 'GPS_STALE_LOST'
  | 'LOCATION_GRACE_EXPIRED';

export interface LocationVerificationEventDocument extends Document {
  sessionId: string;
  verificationType: VerificationType;
  resultCode: LocationEventResultCode;
  lineId: MetroLineId | null;
  stationId: string | null;
  createdAt: Date;
  expiresAt: Date;
}

/**
 * Privacy-preserving location verification audit event.
 * Never stores raw latitude, longitude, or GPS movement history.
 */
const locationVerificationEventSchema = new Schema<LocationVerificationEventDocument>(
  {
    sessionId: {
      type: String,
      required: true,
    },
    verificationType: {
      type: String,
      required: true,
      enum: ['STATION', 'ROUTE_CORRIDOR', 'NONE'],
    },
    resultCode: {
      type: String,
      required: true,
    },
    lineId: {
      type: String,
      enum: ['PURPLE', 'AQUA', null],
      default: null,
    },
    stationId: {
      type: String,
      default: null,
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
  },
  {
    collection: 'locationVerificationEvents',
    versionKey: false,
  },
);

locationVerificationEventSchema.index({ sessionId: 1, createdAt: -1 });
locationVerificationEventSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const LocationVerificationEventModel: Model<LocationVerificationEventDocument> =
  mongoose.models.LocationVerificationEvent ??
  mongoose.model<LocationVerificationEventDocument>(
    'LocationVerificationEvent',
    locationVerificationEventSchema,
  );
