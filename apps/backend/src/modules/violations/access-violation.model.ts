import mongoose, { Schema, type Document, type Model } from 'mongoose';

export type ConfirmedViolationReasonCode = 'OUTSIDE_APPROVED_AREA';

export interface AccessViolationDocument extends Document {
  sessionId: string;
  eventId: string;
  reasonCode: ConfirmedViolationReasonCode;
  verificationReference: string;
  associatedIdentityReference: string | null;
  metadata: Record<string, string | number | boolean>;
  createdAt: Date;
  expiresAt: Date;
}

const accessViolationSchema = new Schema<AccessViolationDocument>(
  {
    sessionId: {
      type: String,
      required: true,
    },
    eventId: {
      type: String,
      required: true,
      unique: true,
    },
    reasonCode: {
      type: String,
      required: true,
      enum: ['OUTSIDE_APPROVED_AREA'],
    },
    verificationReference: {
      type: String,
      required: true,
    },
    associatedIdentityReference: {
      type: String,
      default: null,
      select: false,
    },
    metadata: {
      type: Schema.Types.Mixed,
      default: {},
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
    collection: 'accessViolations',
    versionKey: false,
  },
);

accessViolationSchema.index({ eventId: 1 }, { unique: true });
accessViolationSchema.index({ sessionId: 1, createdAt: -1 });
accessViolationSchema.index({ reasonCode: 1, createdAt: -1 });
// Secondary TTL cleanup preserving historical violations well beyond 24h ban expiry.
accessViolationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const AccessViolationModel: Model<AccessViolationDocument> =
  mongoose.models.AccessViolation ??
  mongoose.model<AccessViolationDocument>('AccessViolation', accessViolationSchema);
