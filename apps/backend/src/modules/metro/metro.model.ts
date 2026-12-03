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

const metroNetworkMetaSchema = new Schema(
  {
    networkKey: { type: String, required: true, unique: true, default: 'PUNE_METRO' },
    routeVersion: { type: String, required: true },
    stationCount: { type: Number, required: true },
    openStationCount: { type: Number, required: true },
    seededAt: { type: Date, required: true },
  },
  { timestamps: true },
);

export type MetroNetworkMetaDocument = InferSchemaType<typeof metroNetworkMetaSchema>;

export const MetroNetworkMetaModel =
  (mongoose.models.MetroNetworkMeta as mongoose.Model<MetroNetworkMetaDocument> | undefined) ??
  mongoose.model<MetroNetworkMetaDocument>('MetroNetworkMeta', metroNetworkMetaSchema);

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
  }

  const openStationCount = PUNE_METRO_SEED.stations.filter(
    (s) => s.operationalStatus === 'OPEN',
  ).length;

  await MetroNetworkMetaModel.updateOne(
    { networkKey: 'PUNE_METRO' },
    {
      $set: {
        networkKey: 'PUNE_METRO',
        routeVersion: PUNE_METRO_SEED.routeVersion,
        stationCount: PUNE_METRO_SEED.stations.length,
        openStationCount,
        seededAt: new Date(),
      },
    },
    { upsert: true },
  );

  logger?.info(
    {
      routeVersion: PUNE_METRO_SEED.routeVersion,
      stationCount: ops.length,
      openStationCount,
    },
    'Pune Metro network seed synchronized',
  );
}
