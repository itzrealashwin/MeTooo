import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type AccessBanStatus = 'ACTIVE' | 'EXPIRED' | 'REVOKED';

export interface AccessBanDocument extends Document {
  banId: string;
  associatedIdentityReference: string | null;
  sessionId: string;
  reason: string;
  violationCount: number;
  status: AccessBanStatus;
  startedAt: Date;
  expiresAt: Date;
  revokedAt: Date | null;
  revokedReason: string | null;
  revokedByAdminId: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const accessBanSchema = new Schema<AccessBanDocument>(
  {
    banId: {
      type: String,
      required: true,
      unique: true,
    },
    associatedIdentityReference: {
      type: String,
      default: null,
      select: false,
    },
    sessionId: {
      type: String,
      required: true,
    },
    reason: {
      type: String,
      required: true,
      default: 'MAX_VIOLATIONS_REACHED',
    },
    violationCount: {
      type: Number,
      required: true,
      min: 1,
    },
    status: {
      type: String,
      required: true,
      enum: ['ACTIVE', 'EXPIRED', 'REVOKED'],
      default: 'ACTIVE',
    },
    startedAt: {
      type: Date,
      required: true,
    },
    expiresAt: {
      type: Date,
      required: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedReason: {
      type: String,
      default: null,
    },
    revokedByAdminId: {
      type: String,
      default: null,
    },
  },
  {
    collection: 'accessBans',
    timestamps: true,
    versionKey: false,
  },
);

accessBanSchema.index({ banId: 1 }, { unique: true });
// Partial unique index guarantees at most one ACTIVE non-revoked ban per session under concurrency.
accessBanSchema.index(
  { sessionId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'ACTIVE', revokedAt: null },
  },
);
accessBanSchema.index({ sessionId: 1, status: 1, expiresAt: 1 });
accessBanSchema.index({ expiresAt: 1 });
accessBanSchema.index({ associatedIdentityReference: 1, status: 1, expiresAt: 1 });

export const AccessBanModel: Model<AccessBanDocument> =
  mongoose.models.AccessBan ?? mongoose.model<AccessBanDocument>('AccessBan', accessBanSchema);
