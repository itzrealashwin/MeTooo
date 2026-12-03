import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { PassengerSessionStatus } from '../../shared/types/express.d.js';

export interface PassengerSessionDocument extends Document {
  sessionId: string;
  sessionSecretHash: string;
  displayName: string;
  normalizedDisplayName: string;
  status: PassengerSessionStatus;
  createdAt: Date;
  lastActivityAt: Date;
  expiresAt: Date;
  displayNameChangedAt: Date | null;
  violationCount: number;
  suspendedUntil: Date | null;
  revokedAt: Date | null;
  revocationReason: string | null;
  lastVerifiedAt: Date | null;
  lastClientLocationTimestamp: number | null;
  consecutiveLocationSuccessCount: number;
  locationGraceStartedAt: Date | null;
  locationGraceExpiresAt: Date | null;
  verifiedLineId: string | null;
  verifiedStationId: string | null;
  verifiedStationName: string | null;
}

const passengerSessionSchema = new Schema<PassengerSessionDocument>(
  {
    sessionId: {
      type: String,
      required: true,
      unique: true,
    },
    sessionSecretHash: {
      type: String,
      required: true,
      select: false,
    },
    displayName: {
      type: String,
      required: true,
      trim: true,
    },
    normalizedDisplayName: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      required: true,
      enum: [
        'LOCATION_CHECK_PENDING',
        'LOCATION_UNVERIFIED',
        'ACTIVE',
        'SUSPENDED',
        'ACCESS_REVOKED',
        'REVOKED',
        'EXPIRED',
      ],
      default: 'LOCATION_CHECK_PENDING',
    },
    createdAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    lastActivityAt: {
      type: Date,
      required: true,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    displayNameChangedAt: {
      type: Date,
      default: null,
    },
    violationCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    suspendedUntil: {
      type: Date,
      default: null,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revocationReason: {
      type: String,
      default: null,
    },
    lastVerifiedAt: {
      type: Date,
      default: null,
    },
    lastClientLocationTimestamp: {
      type: Number,
      default: null,
    },
    consecutiveLocationSuccessCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    locationGraceStartedAt: {
      type: Date,
      default: null,
    },
    locationGraceExpiresAt: {
      type: Date,
      default: null,
    },
    verifiedLineId: {
      type: String,
      default: null,
    },
    verifiedStationId: {
      type: String,
      default: null,
    },
    verifiedStationName: {
      type: String,
      default: null,
    },
  },
  {
    collection: 'passengerSessions',
    versionKey: false,
  },
);

passengerSessionSchema.index({ sessionId: 1 }, { unique: true });
passengerSessionSchema.index({ status: 1, expiresAt: 1 });
passengerSessionSchema.index({ normalizedDisplayName: 1, status: 1 });
// TTL index for automatic background cleanup only; middleware also validates expiresAt explicitly.
passengerSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const PassengerSessionModel: Model<PassengerSessionDocument> =
  mongoose.models.PassengerSession ??
  mongoose.model<PassengerSessionDocument>('PassengerSession', passengerSessionSchema);
