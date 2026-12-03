import mongoose from 'mongoose';
import { AppError } from '../../shared/errors/app-error.js';
import type { PassengerSessionStatus } from '../../shared/types/express.d.js';
import {
  IdempotencyRecordModel,
  type SanitizedSessionSnapshot,
} from './idempotency-record.model.js';
import { PassengerSessionModel } from './passenger-session.model.js';

export interface StoredPassengerSession {
  id: string;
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

export interface CreatePassengerSessionInput {
  sessionId: string;
  sessionSecretHash: string;
  displayName: string;
  normalizedDisplayName: string;
  status: PassengerSessionStatus;
  createdAt: Date;
  lastActivityAt: Date;
  expiresAt: Date;
}

export interface IdempotencyRecordState {
  scope: string;
  key: string;
  requestFingerprint: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
  sessionId: string | null;
  responseSnapshot: SanitizedSessionSnapshot | null;
  lockedUntil: Date;
  expiresAt: Date;
}

export type ClaimIdempotencyResult =
  { claimed: true } | { claimed: false; existing: IdempotencyRecordState };

export interface SessionRepository {
  claimIdempotencyKey(input: {
    scope: string;
    key: string;
    requestFingerprint: string;
    lockedUntil: Date;
    expiresAt: Date;
  }): Promise<ClaimIdempotencyResult>;

  reclaimStaleIdempotencyKey(input: {
    scope: string;
    key: string;
    requestFingerprint: string;
    now: Date;
    lockedUntil: Date;
    expiresAt: Date;
  }): Promise<boolean>;

  getIdempotencyRecord(scope: string, key: string): Promise<IdempotencyRecordState | null>;

  completeIdempotencyRecord(input: {
    scope: string;
    key: string;
    sessionId: string;
    responseSnapshot: SanitizedSessionSnapshot;
  }): Promise<void>;

  releaseIdempotencyRecord(scope: string, key: string): Promise<void>;

  createPassengerSession(input: CreatePassengerSessionInput): Promise<StoredPassengerSession>;

  findSessionBySessionId(sessionId: string): Promise<StoredPassengerSession | null>;

  touchSessionActivity(sessionId: string, activityAt: Date): Promise<boolean>;

  markSessionExpired(sessionId: string): Promise<void>;

  revokeSession(input: {
    sessionId: string;
    reason: string;
    revokedAt: Date;
  }): Promise<{ found: boolean; alreadyRevoked: boolean }>;

  updateLocationVerificationState(input: {
    sessionId: string;
    expectedMinClientTimestamp?: number | null;
    nextStatus: PassengerSessionStatus;
    lastVerifiedAt: Date | null;
    lastClientLocationTimestamp?: number | null;
    consecutiveLocationSuccessCount: number;
    locationGraceStartedAt: Date | null;
    locationGraceExpiresAt: Date | null;
    verifiedLineId: string | null;
    verifiedStationId: string | null;
    verifiedStationName: string | null;
    revokedAt?: Date | null;
    revocationReason?: string | null;
  }): Promise<{ updated: boolean; session: StoredPassengerSession | null }>;

  updateViolationCount(sessionId: string, violationCount: number): Promise<void>;

  suspendSession(input: {
    sessionId: string;
    suspendedUntil: Date;
    violationCount: number;
  }): Promise<void>;

  clearSessionSuspension(input: {
    sessionId: string;
    nextStatus: PassengerSessionStatus;
  }): Promise<void>;
}

function isDuplicateKeyError(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code?: unknown }).code === 11000
  );
}

function assertDatabaseConnected(): void {
  if (mongoose.connection.readyState !== 1) {
    throw AppError.serviceUnavailable(
      'Database connection is temporarily unavailable',
      'DATABASE_UNAVAILABLE',
    );
  }
}

export class MongooseSessionRepository implements SessionRepository {
  async claimIdempotencyKey(input: {
    scope: string;
    key: string;
    requestFingerprint: string;
    lockedUntil: Date;
    expiresAt: Date;
  }): Promise<ClaimIdempotencyResult> {
    assertDatabaseConnected();

    try {
      await IdempotencyRecordModel.create({
        scope: input.scope,
        key: input.key,
        requestFingerprint: input.requestFingerprint,
        status: 'IN_PROGRESS',
        sessionId: null,
        responseSnapshot: null,
        lockedUntil: input.lockedUntil,
        createdAt: new Date(),
        expiresAt: input.expiresAt,
      });

      return { claimed: true };
    } catch (err) {
      if (!isDuplicateKeyError(err)) {
        throw err;
      }

      const existing = await this.getIdempotencyRecord(input.scope, input.key);
      if (!existing) {
        // Record expired/deleted between duplicate error and read; retry claim once.
        return this.claimIdempotencyKey(input);
      }

      return { claimed: false, existing };
    }
  }

  async reclaimStaleIdempotencyKey(input: {
    scope: string;
    key: string;
    requestFingerprint: string;
    now: Date;
    lockedUntil: Date;
    expiresAt: Date;
  }): Promise<boolean> {
    assertDatabaseConnected();

    const updated = await IdempotencyRecordModel.findOneAndUpdate(
      {
        scope: input.scope,
        key: input.key,
        requestFingerprint: input.requestFingerprint,
        status: 'IN_PROGRESS',
        lockedUntil: { $lte: input.now },
      },
      {
        $set: {
          lockedUntil: input.lockedUntil,
          expiresAt: input.expiresAt,
        },
      },
      { new: true },
    ).lean();

    return updated !== null;
  }

  async getIdempotencyRecord(scope: string, key: string): Promise<IdempotencyRecordState | null> {
    assertDatabaseConnected();

    const doc = await IdempotencyRecordModel.findOne({ scope, key }).lean();
    if (!doc) {
      return null;
    }

    return {
      scope: doc.scope,
      key: doc.key,
      requestFingerprint: doc.requestFingerprint,
      status: doc.status,
      sessionId: doc.sessionId,
      responseSnapshot: doc.responseSnapshot,
      lockedUntil: doc.lockedUntil,
      expiresAt: doc.expiresAt,
    };
  }

  async completeIdempotencyRecord(input: {
    scope: string;
    key: string;
    sessionId: string;
    responseSnapshot: SanitizedSessionSnapshot;
  }): Promise<void> {
    assertDatabaseConnected();

    await IdempotencyRecordModel.updateOne(
      { scope: input.scope, key: input.key, status: 'IN_PROGRESS' },
      {
        $set: {
          status: 'COMPLETED',
          sessionId: input.sessionId,
          responseSnapshot: input.responseSnapshot,
        },
      },
    );
  }

  async releaseIdempotencyRecord(scope: string, key: string): Promise<void> {
    if (mongoose.connection.readyState !== 1) {
      return;
    }

    await IdempotencyRecordModel.deleteOne({
      scope,
      key,
      status: 'IN_PROGRESS',
    });
  }

  async createPassengerSession(
    input: CreatePassengerSessionInput,
  ): Promise<StoredPassengerSession> {
    assertDatabaseConnected();

    const created = await PassengerSessionModel.create({
      sessionId: input.sessionId,
      sessionSecretHash: input.sessionSecretHash,
      displayName: input.displayName,
      normalizedDisplayName: input.normalizedDisplayName,
      status: input.status,
      createdAt: input.createdAt,
      lastActivityAt: input.lastActivityAt,
      expiresAt: input.expiresAt,
      displayNameChangedAt: null,
      violationCount: 0,
      suspendedUntil: null,
      revokedAt: null,
      revocationReason: null,
    });

    return {
      id: String(created._id),
      sessionId: created.sessionId,
      sessionSecretHash: created.sessionSecretHash,
      displayName: created.displayName,
      normalizedDisplayName: created.normalizedDisplayName,
      status: created.status,
      createdAt: created.createdAt,
      lastActivityAt: created.lastActivityAt,
      expiresAt: created.expiresAt,
      displayNameChangedAt: created.displayNameChangedAt,
      violationCount: created.violationCount,
      suspendedUntil: created.suspendedUntil,
      revokedAt: created.revokedAt,
      revocationReason: created.revocationReason,
      lastVerifiedAt: created.lastVerifiedAt,
      lastClientLocationTimestamp: created.lastClientLocationTimestamp,
      consecutiveLocationSuccessCount: created.consecutiveLocationSuccessCount,
      locationGraceStartedAt: created.locationGraceStartedAt,
      locationGraceExpiresAt: created.locationGraceExpiresAt,
      verifiedLineId: created.verifiedLineId,
      verifiedStationId: created.verifiedStationId,
      verifiedStationName: created.verifiedStationName,
    };
  }

  async findSessionBySessionId(sessionId: string): Promise<StoredPassengerSession | null> {
    assertDatabaseConnected();

    const doc = await PassengerSessionModel.findOne({ sessionId })
      .select('+sessionSecretHash')
      .lean();

    if (!doc) {
      return null;
    }

    return {
      id: String(doc._id),
      sessionId: doc.sessionId,
      sessionSecretHash: doc.sessionSecretHash,
      displayName: doc.displayName,
      normalizedDisplayName: doc.normalizedDisplayName,
      status: doc.status,
      createdAt: doc.createdAt,
      lastActivityAt: doc.lastActivityAt,
      expiresAt: doc.expiresAt,
      displayNameChangedAt: doc.displayNameChangedAt,
      violationCount: doc.violationCount,
      suspendedUntil: doc.suspendedUntil,
      revokedAt: doc.revokedAt,
      revocationReason: doc.revocationReason,
      lastVerifiedAt: doc.lastVerifiedAt ?? null,
      lastClientLocationTimestamp: doc.lastClientLocationTimestamp ?? null,
      consecutiveLocationSuccessCount: doc.consecutiveLocationSuccessCount ?? 0,
      locationGraceStartedAt: doc.locationGraceStartedAt ?? null,
      locationGraceExpiresAt: doc.locationGraceExpiresAt ?? null,
      verifiedLineId: doc.verifiedLineId ?? null,
      verifiedStationId: doc.verifiedStationId ?? null,
      verifiedStationName: doc.verifiedStationName ?? null,
    };
  }

  async touchSessionActivity(sessionId: string, activityAt: Date): Promise<boolean> {
    if (mongoose.connection.readyState !== 1) {
      return false;
    }

    const result = await PassengerSessionModel.updateOne(
      {
        sessionId,
        status: { $nin: ['ACCESS_REVOKED', 'REVOKED', 'EXPIRED', 'SUSPENDED'] },
        revokedAt: null,
        expiresAt: { $gt: activityAt },
      },
      { $set: { lastActivityAt: activityAt } },
    );

    return result.matchedCount > 0;
  }

  async markSessionExpired(sessionId: string): Promise<void> {
    if (mongoose.connection.readyState !== 1) {
      return;
    }

    await PassengerSessionModel.updateOne(
      {
        sessionId,
        status: { $nin: ['ACCESS_REVOKED', 'REVOKED', 'EXPIRED'] },
      },
      { $set: { status: 'EXPIRED' } },
    );
  }

  async revokeSession(input: {
    sessionId: string;
    reason: string;
    revokedAt: Date;
  }): Promise<{ found: boolean; alreadyRevoked: boolean }> {
    assertDatabaseConnected();

    const updated = await PassengerSessionModel.findOneAndUpdate(
      {
        sessionId: input.sessionId,
        status: { $nin: ['ACCESS_REVOKED', 'REVOKED'] },
      },
      {
        $set: {
          status: 'ACCESS_REVOKED',
          revokedAt: input.revokedAt,
          revocationReason: input.reason,
        },
      },
      { new: true },
    ).lean();

    if (updated) {
      return { found: true, alreadyRevoked: false };
    }

    const existing = await PassengerSessionModel.findOne({ sessionId: input.sessionId }).lean();
    if (!existing) {
      return { found: false, alreadyRevoked: false };
    }

    return { found: true, alreadyRevoked: true };
  }

  async updateLocationVerificationState(input: {
    sessionId: string;
    expectedMinClientTimestamp?: number | null;
    nextStatus: PassengerSessionStatus;
    lastVerifiedAt: Date | null;
    lastClientLocationTimestamp?: number | null;
    consecutiveLocationSuccessCount: number;
    locationGraceStartedAt: Date | null;
    locationGraceExpiresAt: Date | null;
    verifiedLineId: string | null;
    verifiedStationId: string | null;
    verifiedStationName: string | null;
    revokedAt?: Date | null;
    revocationReason?: string | null;
  }): Promise<{ updated: boolean; session: StoredPassengerSession | null }> {
    assertDatabaseConnected();

    const filter: Record<string, unknown> = {
      sessionId: input.sessionId,
      status: { $nin: ['ACCESS_REVOKED', 'REVOKED', 'EXPIRED', 'SUSPENDED'] },
    };

    if (
      input.expectedMinClientTimestamp !== undefined &&
      input.expectedMinClientTimestamp !== null
    ) {
      filter.$or = [
        { lastClientLocationTimestamp: null },
        { lastClientLocationTimestamp: { $lt: input.expectedMinClientTimestamp } },
      ];
    }

    const updateSet: Record<string, unknown> = {
      status: input.nextStatus,
      lastVerifiedAt: input.lastVerifiedAt,
      consecutiveLocationSuccessCount: input.consecutiveLocationSuccessCount,
      locationGraceStartedAt: input.locationGraceStartedAt,
      locationGraceExpiresAt: input.locationGraceExpiresAt,
      verifiedLineId: input.verifiedLineId,
      verifiedStationId: input.verifiedStationId,
      verifiedStationName: input.verifiedStationName,
    };

    if (input.lastClientLocationTimestamp !== undefined) {
      updateSet.lastClientLocationTimestamp = input.lastClientLocationTimestamp;
    }
    if (input.revokedAt !== undefined) {
      updateSet.revokedAt = input.revokedAt;
    }
    if (input.revocationReason !== undefined) {
      updateSet.revocationReason = input.revocationReason;
    }

    const updated = await PassengerSessionModel.findOneAndUpdate(
      filter,
      { $set: updateSet },
      { new: true },
    ).lean();

    if (!updated) {
      const current = await this.findSessionBySessionId(input.sessionId);
      return { updated: false, session: current };
    }

    return {
      updated: true,
      session: {
        id: String(updated._id),
        sessionId: updated.sessionId,
        sessionSecretHash: '',
        displayName: updated.displayName,
        normalizedDisplayName: updated.normalizedDisplayName,
        status: updated.status,
        createdAt: updated.createdAt,
        lastActivityAt: updated.lastActivityAt,
        expiresAt: updated.expiresAt,
        displayNameChangedAt: updated.displayNameChangedAt,
        violationCount: updated.violationCount,
        suspendedUntil: updated.suspendedUntil,
        revokedAt: updated.revokedAt,
        revocationReason: updated.revocationReason,
        lastVerifiedAt: updated.lastVerifiedAt ?? null,
        lastClientLocationTimestamp: updated.lastClientLocationTimestamp ?? null,
        consecutiveLocationSuccessCount: updated.consecutiveLocationSuccessCount ?? 0,
        locationGraceStartedAt: updated.locationGraceStartedAt ?? null,
        locationGraceExpiresAt: updated.locationGraceExpiresAt ?? null,
        verifiedLineId: updated.verifiedLineId ?? null,
        verifiedStationId: updated.verifiedStationId ?? null,
        verifiedStationName: updated.verifiedStationName ?? null,
      },
    };
  }

  async updateViolationCount(sessionId: string, violationCount: number): Promise<void> {
    assertDatabaseConnected();

    await PassengerSessionModel.updateOne({ sessionId }, { $set: { violationCount } });
  }

  async suspendSession(input: {
    sessionId: string;
    suspendedUntil: Date;
    violationCount: number;
  }): Promise<void> {
    assertDatabaseConnected();

    await PassengerSessionModel.updateOne(
      {
        sessionId: input.sessionId,
        status: { $nin: ['ACCESS_REVOKED', 'REVOKED', 'EXPIRED'] },
      },
      {
        $set: {
          status: 'SUSPENDED',
          suspendedUntil: input.suspendedUntil,
          violationCount: input.violationCount,
          locationGraceStartedAt: null,
          locationGraceExpiresAt: null,
          verifiedLineId: null,
          verifiedStationId: null,
          verifiedStationName: null,
        },
      },
    );
  }

  async clearSessionSuspension(input: {
    sessionId: string;
    nextStatus: PassengerSessionStatus;
  }): Promise<void> {
    assertDatabaseConnected();

    await PassengerSessionModel.updateOne(
      {
        sessionId: input.sessionId,
        status: 'SUSPENDED',
      },
      {
        $set: {
          status: input.nextStatus,
          suspendedUntil: null,
        },
      },
    );
  }
}
