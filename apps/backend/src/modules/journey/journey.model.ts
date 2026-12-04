import mongoose, { Schema, type InferSchemaType } from 'mongoose';

const journeyLegSchema = new Schema(
  {
    legIndex: { type: Number, required: true },
    lineId: { type: String, enum: ['PURPLE', 'AQUA', 'PINK'], required: true },
    lineName: { type: String, required: true },
    direction: { type: String, required: true },
    fromStationId: { type: String, required: true },
    fromStationName: { type: String, required: true },
    toStationId: { type: String, required: true },
    toStationName: { type: String, required: true },
    interchangeStationId: { type: String },
    interchangeStationName: { type: String },
    stopCount: { type: Number, required: true },
    stationIds: { type: [String], required: true },
    status: {
      type: String,
      enum: [
        'PLANNED',
        'WAITING_TO_BOARD',
        'ACTIVE',
        'TRANSFER_PENDING',
        'WAITING_FOR_NEXT_TRAIN',
        'COMPLETED',
      ],
      required: true,
    },
    assignedTrainId: { type: String },
    roomId: { type: String },
    matchedAt: { type: Date },
    completedAt: { type: Date },
  },
  { _id: false },
);

const journeySchema = new Schema(
  {
    journeyId: { type: String, required: true, unique: true, index: true },
    passengerId: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ['ACTIVE', 'IN_TRANSFER', 'COMPLETED', 'CANCELLED'],
      required: true,
      index: true,
    },
    routeVersion: { type: String, required: true },
    fromStationId: { type: String, required: true },
    fromStationName: { type: String, required: true },
    toStationId: { type: String, required: true },
    toStationName: { type: String, required: true },
    isDirect: { type: Boolean, required: true },
    transferCount: { type: Number, required: true },
    totalStops: { type: Number, required: true },
    currentLegIndex: { type: Number, required: true, default: 0 },
    legs: { type: [journeyLegSchema], required: true },
    activeRoomId: { type: String, default: null },
    transferExpiresAt: { type: Date, default: null },
    outsideMetroExempt: { type: Boolean, required: true, default: false },
    completedAt: { type: Date },
    cancelledAt: { type: Date },
  },
  { timestamps: true },
);

// Enforce at most one non-terminal journey per passenger at the database level
journeySchema.index(
  { passengerId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['ACTIVE', 'IN_TRANSFER'] } },
  },
);

export type JourneyDocument = InferSchemaType<typeof journeySchema>;

export const JourneyModel =
  (mongoose.models.Journey as mongoose.Model<JourneyDocument> | undefined) ??
  mongoose.model<JourneyDocument>('Journey', journeySchema);

const journeyIdempotencyRecordSchema = new Schema(
  {
    compositeKey: { type: String, required: true, unique: true, index: true },
    passengerId: { type: String, required: true },
    operation: { type: String, required: true },
    statusCode: { type: Number, required: true },
    responseBody: { type: Schema.Types.Mixed, required: true },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
  },
  { timestamps: true, collection: 'journeyIdempotencyRecords' },
);

export type JourneyIdempotencyRecordDocument = InferSchemaType<
  typeof journeyIdempotencyRecordSchema
>;

export const JourneyIdempotencyRecordModel =
  (mongoose.models.JourneyIdempotencyRecord as
    | mongoose.Model<JourneyIdempotencyRecordDocument>
    | undefined) ??
  mongoose.model<JourneyIdempotencyRecordDocument>(
    'JourneyIdempotencyRecord',
    journeyIdempotencyRecordSchema,
  );
