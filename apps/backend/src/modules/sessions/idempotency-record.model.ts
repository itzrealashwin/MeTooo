import mongoose, { Schema, type Document, type Model } from 'mongoose';
import type { PassengerSessionStatus } from '../../shared/types/express.d.js';

export interface SanitizedSessionSnapshot {
  sessionId: string;
  displayName: string;
  status: PassengerSessionStatus;
  createdAt: string;
  expiresAt: string;
}

export interface IdempotencyRecordDocument extends Document {
  scope: string;
  key: string;
  requestFingerprint: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
  sessionId: string | null;
  responseSnapshot: SanitizedSessionSnapshot | null;
  lockedUntil: Date;
  createdAt: Date;
  expiresAt: Date;
}

const responseSnapshotSchema = new Schema<SanitizedSessionSnapshot>(
  {
    sessionId: { type: String, required: true },
    displayName: { type: String, required: true },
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
    },
    createdAt: { type: String, required: true },
    expiresAt: { type: String, required: true },
  },
  { _id: false },
);

const idempotencyRecordSchema = new Schema<IdempotencyRecordDocument>(
  {
    scope: {
      type: String,
      required: true,
    },
    key: {
      type: String,
      required: true,
    },
    requestFingerprint: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      required: true,
      enum: ['IN_PROGRESS', 'COMPLETED'],
      default: 'IN_PROGRESS',
    },
    sessionId: {
      type: String,
      default: null,
    },
    responseSnapshot: {
      type: responseSnapshotSchema,
      default: null,
    },
    lockedUntil: {
      type: Date,
      required: true,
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
    collection: 'idempotencyRecords',
    versionKey: false,
  },
);

idempotencyRecordSchema.index({ scope: 1, key: 1 }, { unique: true });
idempotencyRecordSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const IdempotencyRecordModel: Model<IdempotencyRecordDocument> =
  mongoose.models.IdempotencyRecord ??
  mongoose.model<IdempotencyRecordDocument>('IdempotencyRecord', idempotencyRecordSchema);
