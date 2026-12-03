import mongoose from 'mongoose';
import { AppError } from '../../shared/errors/app-error.js';
import { AccessBanModel, type AccessBanStatus } from './access-ban.model.js';
import {
  AccessViolationModel,
  type ConfirmedViolationReasonCode,
} from './access-violation.model.js';

export interface StoredAccessViolation {
  id: string;
  sessionId: string;
  eventId: string;
  reasonCode: ConfirmedViolationReasonCode;
  verificationReference: string;
  metadata: Record<string, string | number | boolean>;
  createdAt: Date;
  expiresAt: Date;
}

export interface StoredAccessBan {
  id: string;
  banId: string;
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

export interface ViolationHistoryFilter {
  sessionId?: string;
  reasonCode?: ConfirmedViolationReasonCode;
  from?: Date;
  to?: Date;
  page: number;
  limit: number;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface ViolationsRepository {
  recordViolationIfNew(input: {
    sessionId: string;
    eventId: string;
    reasonCode: ConfirmedViolationReasonCode;
    verificationReference: string;
    associatedIdentityReference: string | null;
    metadata: Record<string, string | number | boolean>;
    createdAt: Date;
    expiresAt: Date;
  }): Promise<{ inserted: boolean; violation: StoredAccessViolation }>;

  countViolationsInWindow(input: {
    sessionId: string;
    windowStart: Date;
    now: Date;
  }): Promise<number>;

  listViolations(filter: ViolationHistoryFilter): Promise<PaginatedResult<StoredAccessViolation>>;

  findActiveBanBySessionId(sessionId: string): Promise<StoredAccessBan | null>;

  findLatestBanBySessionId(sessionId: string): Promise<StoredAccessBan | null>;

  findBanById(banId: string): Promise<StoredAccessBan | null>;

  createActiveBanAtomic(input: {
    banId: string;
    sessionId: string;
    associatedIdentityReference: string | null;
    reason: string;
    violationCount: number;
    startedAt: Date;
    expiresAt: Date;
  }): Promise<{ created: boolean; ban: StoredAccessBan }>;

  expireBan(banId: string): Promise<StoredAccessBan | null>;

  revokeBan(input: {
    banId: string;
    adminId: string;
    reason: string;
    revokedAt: Date;
  }): Promise<StoredAccessBan | null>;

  listActiveBans(input: {
    page: number;
    limit: number;
    now: Date;
  }): Promise<PaginatedResult<StoredAccessBan>>;
}

function assertDatabaseConnected(): void {
  if (mongoose.connection.readyState !== 1) {
    throw AppError.serviceUnavailable(
      'Database connection is temporarily unavailable',
      'DATABASE_UNAVAILABLE',
    );
  }
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

function mapViolation(doc: {
  _id: unknown;
  sessionId: string;
  eventId: string;
  reasonCode: ConfirmedViolationReasonCode;
  verificationReference: string;
  metadata?: Record<string, string | number | boolean>;
  createdAt: Date;
  expiresAt: Date;
}): StoredAccessViolation {
  return {
    id: String(doc._id),
    sessionId: doc.sessionId,
    eventId: doc.eventId,
    reasonCode: doc.reasonCode,
    verificationReference: doc.verificationReference,
    metadata: doc.metadata ?? {},
    createdAt: doc.createdAt,
    expiresAt: doc.expiresAt,
  };
}

function mapBan(doc: {
  _id: unknown;
  banId: string;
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
}): StoredAccessBan {
  return {
    id: String(doc._id),
    banId: doc.banId,
    sessionId: doc.sessionId,
    reason: doc.reason,
    violationCount: doc.violationCount,
    status: doc.status,
    startedAt: doc.startedAt,
    expiresAt: doc.expiresAt,
    revokedAt: doc.revokedAt ?? null,
    revokedReason: doc.revokedReason ?? null,
    revokedByAdminId: doc.revokedByAdminId ?? null,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export class MongooseViolationsRepository implements ViolationsRepository {
  async recordViolationIfNew(input: {
    sessionId: string;
    eventId: string;
    reasonCode: ConfirmedViolationReasonCode;
    verificationReference: string;
    associatedIdentityReference: string | null;
    metadata: Record<string, string | number | boolean>;
    createdAt: Date;
    expiresAt: Date;
  }): Promise<{ inserted: boolean; violation: StoredAccessViolation }> {
    assertDatabaseConnected();

    try {
      const created = await AccessViolationModel.create({
        sessionId: input.sessionId,
        eventId: input.eventId,
        reasonCode: input.reasonCode,
        verificationReference: input.verificationReference,
        associatedIdentityReference: input.associatedIdentityReference,
        metadata: input.metadata,
        createdAt: input.createdAt,
        expiresAt: input.expiresAt,
      });

      return { inserted: true, violation: mapViolation(created) };
    } catch (err) {
      if (!isDuplicateKeyError(err)) {
        throw err;
      }

      const existing = await AccessViolationModel.findOne({ eventId: input.eventId }).lean();
      if (!existing) {
        throw err;
      }

      return { inserted: false, violation: mapViolation(existing) };
    }
  }

  async countViolationsInWindow(input: {
    sessionId: string;
    windowStart: Date;
    now: Date;
  }): Promise<number> {
    assertDatabaseConnected();

    return AccessViolationModel.countDocuments({
      sessionId: input.sessionId,
      createdAt: {
        $gte: input.windowStart,
        $lte: input.now,
      },
    });
  }

  async listViolations(
    filter: ViolationHistoryFilter,
  ): Promise<PaginatedResult<StoredAccessViolation>> {
    assertDatabaseConnected();

    const query: Record<string, unknown> = {};
    if (filter.sessionId) {
      query.sessionId = filter.sessionId;
    }
    if (filter.reasonCode) {
      query.reasonCode = filter.reasonCode;
    }
    if (filter.from || filter.to) {
      const createdAt: Record<string, Date> = {};
      if (filter.from) {
        createdAt.$gte = filter.from;
      }
      if (filter.to) {
        createdAt.$lte = filter.to;
      }
      query.createdAt = createdAt;
    }

    const skip = (filter.page - 1) * filter.limit;
    const [docs, total] = await Promise.all([
      AccessViolationModel.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(filter.limit)
        .lean(),
      AccessViolationModel.countDocuments(query),
    ]);

    return {
      items: docs.map(mapViolation),
      total,
      page: filter.page,
      limit: filter.limit,
    };
  }

  async findActiveBanBySessionId(sessionId: string): Promise<StoredAccessBan | null> {
    assertDatabaseConnected();

    const doc = await AccessBanModel.findOne({
      sessionId,
      status: 'ACTIVE',
      revokedAt: null,
    }).lean();

    return doc ? mapBan(doc) : null;
  }

  async findLatestBanBySessionId(sessionId: string): Promise<StoredAccessBan | null> {
    assertDatabaseConnected();

    const doc = await AccessBanModel.findOne({ sessionId }).sort({ createdAt: -1 }).lean();
    return doc ? mapBan(doc) : null;
  }

  async findBanById(banId: string): Promise<StoredAccessBan | null> {
    assertDatabaseConnected();

    const doc = await AccessBanModel.findOne({ banId }).lean();
    return doc ? mapBan(doc) : null;
  }

  async createActiveBanAtomic(input: {
    banId: string;
    sessionId: string;
    associatedIdentityReference: string | null;
    reason: string;
    violationCount: number;
    startedAt: Date;
    expiresAt: Date;
  }): Promise<{ created: boolean; ban: StoredAccessBan }> {
    assertDatabaseConnected();

    try {
      const created = await AccessBanModel.create({
        banId: input.banId,
        sessionId: input.sessionId,
        associatedIdentityReference: input.associatedIdentityReference,
        reason: input.reason,
        violationCount: input.violationCount,
        status: 'ACTIVE',
        startedAt: input.startedAt,
        expiresAt: input.expiresAt,
        revokedAt: null,
        revokedReason: null,
        revokedByAdminId: null,
      });

      return { created: true, ban: mapBan(created) };
    } catch (err) {
      if (!isDuplicateKeyError(err)) {
        throw err;
      }

      const existing = await this.findActiveBanBySessionId(input.sessionId);
      if (!existing) {
        throw err;
      }

      return { created: false, ban: existing };
    }
  }

  async expireBan(banId: string): Promise<StoredAccessBan | null> {
    assertDatabaseConnected();

    const updated = await AccessBanModel.findOneAndUpdate(
      { banId, status: 'ACTIVE', revokedAt: null },
      { $set: { status: 'EXPIRED' } },
      { new: true },
    ).lean();

    return updated ? mapBan(updated) : await this.findBanById(banId);
  }

  async revokeBan(input: {
    banId: string;
    adminId: string;
    reason: string;
    revokedAt: Date;
  }): Promise<StoredAccessBan | null> {
    assertDatabaseConnected();

    const updated = await AccessBanModel.findOneAndUpdate(
      { banId: input.banId, revokedAt: null },
      {
        $set: {
          status: 'REVOKED',
          revokedAt: input.revokedAt,
          revokedReason: input.reason,
          revokedByAdminId: input.adminId,
        },
      },
      { new: true },
    ).lean();

    return updated ? mapBan(updated) : null;
  }

  async listActiveBans(input: {
    page: number;
    limit: number;
    now: Date;
  }): Promise<PaginatedResult<StoredAccessBan>> {
    assertDatabaseConnected();

    const query = {
      status: 'ACTIVE' as const,
      revokedAt: null,
      expiresAt: { $gt: input.now },
    };
    const skip = (input.page - 1) * input.limit;

    const [docs, total] = await Promise.all([
      AccessBanModel.find(query).sort({ startedAt: -1 }).skip(skip).limit(input.limit).lean(),
      AccessBanModel.countDocuments(query),
    ]);

    return {
      items: docs.map(mapBan),
      total,
      page: input.page,
      limit: input.limit,
    };
  }
}
