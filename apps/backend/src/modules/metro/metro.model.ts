import mongoose, { Schema, type InferSchemaType } from 'mongoose';
import type { Logger } from 'pino';
import { PUNE_METRO_SEED } from './metro.seed.js';
import type { MetroStation } from './metro.types.js';

const interchangeSchema = new Schema(
  {
    stationId: { type: String, required: true },
    lines: { type: [String], enum: ['PURPLE', 'AQUA', 'PINK'], required: true },
  },
  { _id: false },
);

const stationSchema = new Schema(
  {
    stationId: { type: String, required: true, unique: true, index: true },
    name: { type: String, required: true },
    lines: { type: [String], enum: ['PURPLE', 'AQUA', 'PINK'], required: true },
    sequenceByLine: {
      PURPLE: { type: Number },
      AQUA: { type: Number },
      PINK: { type: Number },
    },
    coordinates: {
      lat: { type: Number, required: true },
      lng: { type: Number, required: true },
    },
    geofenceRadiusMeters: { type: Number, required: true, default: 150 },
    operationalStatus: {
      type: String,
      enum: ['OPEN', 'CLOSED', 'UNDER_CONSTRUCTION'],
      required: true,
      index: true,
    },
    interchanges: { type: [interchangeSchema], default: [] },
    routeVersion: { type: String, required: true },
  },
  { timestamps: true },
);

export type StationDocument = InferSchemaType<typeof stationSchema>;

export const StationModel =
  (mongoose.models.Station as mongoose.Model<StationDocument> | undefined) ??
  mongoose.model<StationDocument>('Station', stationSchema);

export async function seedMetroNetwork(logger?: Logger): Promise<void> {
  const ops = PUNE_METRO_SEED.stations.map((station: MetroStation) => ({
    updateOne: {
      filter: { stationId: station.stationId },
      update: {
        $set: {
          ...station,
          routeVersion: PUNE_METRO_SEED.routeVersion,
        },
      },
      upsert: true,
    },
  }));

  if (ops.length > 0) {
    await StationModel.bulkWrite(ops, { ordered: false });
    logger?.info(
      {
        routeVersion: PUNE_METRO_SEED.routeVersion,
        stationCount: ops.length,
      },
      'Pune Metro network seed synchronized',
    );
  }
}
