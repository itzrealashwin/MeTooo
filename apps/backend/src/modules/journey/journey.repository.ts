import mongoose from 'mongoose';
import { JourneyIdempotencyRecordModel, JourneyModel } from './journey.model.js';
import type { JourneyLeg, JourneyRecord } from './journey.types.js';

export interface StoredIdempotencyResponse {
  statusCode: number;
  responseBody: JourneyRecord;
}

export interface JourneyRepository {
  findActiveByPassengerId(passengerId: string): Promise<JourneyRecord | null>;
  findById(journeyId: string): Promise<JourneyRecord | null>;
  create(journey: JourneyRecord): Promise<JourneyRecord>;
  save(journey: JourneyRecord): Promise<JourneyRecord>;
  getIdempotencyRecord(
    compositeKey: string,
  ): Promise<StoredIdempotencyResponse | null>;
  saveIdempotencyRecord(options: {
    compositeKey: string;
    passengerId: string;
    operation: string;
    statusCode: number;
    responseBody: JourneyRecord;
    ttlSeconds?: number;
  }): Promise<void>;
}

function toIsoString(val: unknown): string | undefined {
  if (!val) return undefined;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'string') return val;
  return undefined;
}

function mapDocToJourneyRecord(doc: Record<string, unknown>): JourneyRecord {
  const rawLegs = (doc.legs as Array<Record<string, unknown>>) ?? [];
  const legs: JourneyLeg[] = rawLegs.map((leg) => ({
    legIndex: Number(leg.legIndex),
    lineId: leg.lineId as JourneyLeg['lineId'],
    lineName: String(leg.lineName),
    direction: String(leg.direction),
    fromStationId: String(leg.fromStationId),
    fromStationName: String(leg.fromStationName),
    toStationId: String(leg.toStationId),
    toStationName: String(leg.toStationName),
    ...(leg.interchangeStationId ? { interchangeStationId: String(leg.interchangeStationId) } : {}),
    ...(leg.interchangeStationName
      ? { interchangeStationName: String(leg.interchangeStationName) }
      : {}),
    stopCount: Number(leg.stopCount),
    stationIds: (leg.stationIds as string[]) ?? [],
    status: leg.status as JourneyLeg['status'],
    ...(leg.assignedTrainId ? { assignedTrainId: String(leg.assignedTrainId) } : {}),
    ...(leg.roomId ? { roomId: String(leg.roomId) } : {}),
    ...(leg.matchedAt ? { matchedAt: toIsoString(leg.matchedAt) } : {}),
    ...(leg.completedAt ? { completedAt: toIsoString(leg.completedAt) } : {}),
  }));

  return {
    journeyId: String(doc.journeyId),
    passengerId: String(doc.passengerId),
    status: doc.status as JourneyRecord['status'],
    routeVersion: String(doc.routeVersion),
    fromStationId: String(doc.fromStationId),
    fromStationName: String(doc.fromStationName),
    toStationId: String(doc.toStationId),
    toStationName: String(doc.toStationName),
    isDirect: Boolean(doc.isDirect),
    transferCount: Number(doc.transferCount),
    totalStops: Number(doc.totalStops),
    currentLegIndex: Number(doc.currentLegIndex),
    legs,
    activeRoomId: doc.activeRoomId ? String(doc.activeRoomId) : null,
    transferExpiresAt: toIsoString(doc.transferExpiresAt) ?? null,
    outsideMetroExempt: Boolean(doc.outsideMetroExempt),
    createdAt: toIsoString(doc.createdAt) ?? new Date().toISOString(),
    updatedAt: toIsoString(doc.updatedAt) ?? new Date().toISOString(),
    ...(doc.completedAt ? { completedAt: toIsoString(doc.completedAt) } : {}),
    ...(doc.cancelledAt ? { cancelledAt: toIsoString(doc.cancelledAt) } : {}),
  };
}

export class MongooseJourneyRepository implements JourneyRepository {
  async findActiveByPassengerId(passengerId: string): Promise<JourneyRecord | null> {
    if (mongoose.connection.readyState !== 1) {
      return null;
    }
    const doc = await JourneyModel.findOne({
      passengerId,
      status: { $in: ['ACTIVE', 'IN_TRANSFER'] },
    }).lean();
    return doc ? mapDocToJourneyRecord(doc as unknown as Record<string, unknown>) : null;
  }

  async findById(journeyId: string): Promise<JourneyRecord | null> {
    if (mongoose.connection.readyState !== 1) {
      return null;
    }
    const doc = await JourneyModel.findOne({ journeyId }).lean();
    return doc ? mapDocToJourneyRecord(doc as unknown as Record<string, unknown>) : null;
  }

  async create(journey: JourneyRecord): Promise<JourneyRecord> {
    const created = await JourneyModel.create(journey);
    return mapDocToJourneyRecord(created.toObject() as unknown as Record<string, unknown>);
  }

  async save(journey: JourneyRecord): Promise<JourneyRecord> {
    const updated = await JourneyModel.findOneAndUpdate(
      { journeyId: journey.journeyId },
      { $set: journey },
      { new: true },
    ).lean();
    if (!updated) {
      return journey;
    }
    return mapDocToJourneyRecord(updated as unknown as Record<string, unknown>);
  }

  async getIdempotencyRecord(
    compositeKey: string,
  ): Promise<StoredIdempotencyResponse | null> {
    if (mongoose.connection.readyState !== 1) {
      return null;
    }
    const doc = await JourneyIdempotencyRecordModel.findOne({
      compositeKey,
      expiresAt: { $gt: new Date() },
    }).lean();
    if (!doc) return null;
    return {
      statusCode: Number(doc.statusCode),
      responseBody: doc.responseBody as JourneyRecord,
    };
  }

  async saveIdempotencyRecord(options: {
    compositeKey: string;
    passengerId: string;
    operation: string;
    statusCode: number;
    responseBody: JourneyRecord;
    ttlSeconds?: number;
  }): Promise<void> {
    if (mongoose.connection.readyState !== 1) {
      return;
    }
    const ttlMs = (options.ttlSeconds ?? 3600) * 1000;
    await JourneyIdempotencyRecordModel.updateOne(
      { compositeKey: options.compositeKey },
      {
        $setOnInsert: {
          compositeKey: options.compositeKey,
          passengerId: options.passengerId,
          operation: options.operation,
          statusCode: options.statusCode,
          responseBody: options.responseBody,
          expiresAt: new Date(Date.now() + ttlMs),
        },
      },
      { upsert: true },
    );
  }
}

export class InMemoryJourneyRepository implements JourneyRepository {
  private readonly journeys = new Map<string, JourneyRecord>();
  private readonly idempotency = new Map<
    string,
    StoredIdempotencyResponse & { expiresAtMs: number }
  >();

  async findActiveByPassengerId(passengerId: string): Promise<JourneyRecord | null> {
    for (const journey of this.journeys.values()) {
      if (
        journey.passengerId === passengerId &&
        (journey.status === 'ACTIVE' || journey.status === 'IN_TRANSFER')
      ) {
        return structuredClone(journey);
      }
    }
    return null;
  }

  async findById(journeyId: string): Promise<JourneyRecord | null> {
    const found = this.journeys.get(journeyId);
    return found ? structuredClone(found) : null;
  }

  async create(journey: JourneyRecord): Promise<JourneyRecord> {
    const copy = structuredClone(journey);
    this.journeys.set(copy.journeyId, copy);
    return structuredClone(copy);
  }

  async save(journey: JourneyRecord): Promise<JourneyRecord> {
    const copy = structuredClone(journey);
    this.journeys.set(copy.journeyId, copy);
    return structuredClone(copy);
  }

  async getIdempotencyRecord(
    compositeKey: string,
  ): Promise<StoredIdempotencyResponse | null> {
    const entry = this.idempotency.get(compositeKey);
    if (!entry || entry.expiresAtMs <= Date.now()) {
      return null;
    }
    return {
      statusCode: entry.statusCode,
      responseBody: structuredClone(entry.responseBody),
    };
  }

  async saveIdempotencyRecord(options: {
    compositeKey: string;
    passengerId: string;
    operation: string;
    statusCode: number;
    responseBody: JourneyRecord;
    ttlSeconds?: number;
  }): Promise<void> {
    if (this.idempotency.has(options.compositeKey)) {
      return;
    }
    const ttlMs = (options.ttlSeconds ?? 3600) * 1000;
    this.idempotency.set(options.compositeKey, {
      statusCode: options.statusCode,
      responseBody: structuredClone(options.responseBody),
      expiresAtMs: Date.now() + ttlMs,
    });
  }
}
