import type { SanitizedSessionSnapshot } from '../../src/modules/sessions/idempotency-record.model.js';
import type {
  ClaimIdempotencyResult,
  CreatePassengerSessionInput,
  IdempotencyRecordState,
  SessionRepository,
  StoredPassengerSession,
} from '../../src/modules/sessions/sessions.repository.js';

export class InMemorySessionRepository implements SessionRepository {
  public readonly sessions = new Map<string, StoredPassengerSession>();
  public readonly idempotencyRecords = new Map<string, IdempotencyRecordState>();
  private counter = 0;

  private compositeKey(scope: string, key: string): string {
    return `${scope}::${key}`;
  }

  async claimIdempotencyKey(input: {
    scope: string;
    key: string;
    requestFingerprint: string;
    lockedUntil: Date;
    expiresAt: Date;
  }): Promise<ClaimIdempotencyResult> {
    const mapKey = this.compositeKey(input.scope, input.key);
    const existing = this.idempotencyRecords.get(mapKey);

    if (existing) {
      return { claimed: false, existing: { ...existing } };
    }

    const created: IdempotencyRecordState = {
      scope: input.scope,
      key: input.key,
      requestFingerprint: input.requestFingerprint,
      status: 'IN_PROGRESS',
      sessionId: null,
      responseSnapshot: null,
      lockedUntil: input.lockedUntil,
      expiresAt: input.expiresAt,
    };

    this.idempotencyRecords.set(mapKey, created);
    return { claimed: true };
  }

  async reclaimStaleIdempotencyKey(input: {
    scope: string;
    key: string;
    requestFingerprint: string;
    now: Date;
    lockedUntil: Date;
    expiresAt: Date;
  }): Promise<boolean> {
    const mapKey = this.compositeKey(input.scope, input.key);
    const existing = this.idempotencyRecords.get(mapKey);

    if (
      !existing ||
      existing.status !== 'IN_PROGRESS' ||
      existing.requestFingerprint !== input.requestFingerprint ||
      existing.lockedUntil.getTime() > input.now.getTime()
    ) {
      return false;
    }

    existing.lockedUntil = input.lockedUntil;
    existing.expiresAt = input.expiresAt;
    return true;
  }

  async getIdempotencyRecord(scope: string, key: string): Promise<IdempotencyRecordState | null> {
    const existing = this.idempotencyRecords.get(this.compositeKey(scope, key));
    return existing ? { ...existing } : null;
  }

  async completeIdempotencyRecord(input: {
    scope: string;
    key: string;
    sessionId: string;
    responseSnapshot: SanitizedSessionSnapshot;
  }): Promise<void> {
    const existing = this.idempotencyRecords.get(this.compositeKey(input.scope, input.key));
    if (!existing || existing.status !== 'IN_PROGRESS') {
      return;
    }

    existing.status = 'COMPLETED';
    existing.sessionId = input.sessionId;
    existing.responseSnapshot = input.responseSnapshot;
  }

  async releaseIdempotencyRecord(scope: string, key: string): Promise<void> {
    const mapKey = this.compositeKey(scope, key);
    const existing = this.idempotencyRecords.get(mapKey);
    if (existing?.status === 'IN_PROGRESS') {
      this.idempotencyRecords.delete(mapKey);
    }
  }

  async createPassengerSession(
    input: CreatePassengerSessionInput,
  ): Promise<StoredPassengerSession> {
    // Yield a microtask to allow concurrent request tests to interleave realistically.
    await Promise.resolve();

    if (this.sessions.has(input.sessionId)) {
      throw new Error(`Duplicate sessionId: ${input.sessionId}`);
    }

    this.counter += 1;
    const stored: StoredPassengerSession = {
      id: `mem-id-${this.counter}`,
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
      lastVerifiedAt: null,
      lastClientLocationTimestamp: null,
      consecutiveLocationSuccessCount: 0,
      locationGraceStartedAt: null,
      locationGraceExpiresAt: null,
      verifiedLineId: null,
      verifiedStationId: null,
      verifiedStationName: null,
    };

    this.sessions.set(input.sessionId, stored);
    return { ...stored };
  }

  async findSessionBySessionId(sessionId: string): Promise<StoredPassengerSession | null> {
    const found = this.sessions.get(sessionId);
    return found ? { ...found } : null;
  }

  async touchSessionActivity(sessionId: string, activityAt: Date): Promise<boolean> {
    // Yield a microtask so concurrent heartbeat + logout tests can interleave.
    await Promise.resolve();

    const found = this.sessions.get(sessionId);
    if (
      !found ||
      found.status === 'ACCESS_REVOKED' ||
      found.status === 'REVOKED' ||
      found.status === 'EXPIRED' ||
      found.status === 'SUSPENDED' ||
      found.revokedAt !== null ||
      found.expiresAt.getTime() <= activityAt.getTime()
    ) {
      return false;
    }

    found.lastActivityAt = activityAt;
    return true;
  }

  async markSessionExpired(sessionId: string): Promise<void> {
    const found = this.sessions.get(sessionId);
    if (
      found &&
      found.status !== 'ACCESS_REVOKED' &&
      found.status !== 'REVOKED' &&
      found.status !== 'EXPIRED'
    ) {
      found.status = 'EXPIRED';
    }
  }

  async revokeSession(input: {
    sessionId: string;
    reason: string;
    revokedAt: Date;
  }): Promise<{ found: boolean; alreadyRevoked: boolean }> {
    const found = this.sessions.get(input.sessionId);
    if (!found) {
      return { found: false, alreadyRevoked: false };
    }

    if (found.status === 'ACCESS_REVOKED' || found.status === 'REVOKED') {
      return { found: true, alreadyRevoked: true };
    }

    found.status = 'ACCESS_REVOKED';
    found.revokedAt = input.revokedAt;
    found.revocationReason = input.reason;
    return { found: true, alreadyRevoked: false };
  }

  async updateLocationVerificationState(input: {
    sessionId: string;
    expectedMinClientTimestamp?: number | null;
    nextStatus: StoredPassengerSession['status'];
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
    await Promise.resolve();

    const found = this.sessions.get(input.sessionId);
    if (
      !found ||
      found.status === 'ACCESS_REVOKED' ||
      found.status === 'REVOKED' ||
      found.status === 'EXPIRED' ||
      found.status === 'SUSPENDED'
    ) {
      return { updated: false, session: found ? { ...found } : null };
    }

    if (
      input.expectedMinClientTimestamp !== undefined &&
      input.expectedMinClientTimestamp !== null &&
      found.lastClientLocationTimestamp !== null &&
      input.expectedMinClientTimestamp <= found.lastClientLocationTimestamp
    ) {
      return { updated: false, session: { ...found } };
    }

    found.status = input.nextStatus;
    found.lastVerifiedAt = input.lastVerifiedAt;
    if (input.lastClientLocationTimestamp !== undefined) {
      found.lastClientLocationTimestamp = input.lastClientLocationTimestamp;
    }
    found.consecutiveLocationSuccessCount = input.consecutiveLocationSuccessCount;
    found.locationGraceStartedAt = input.locationGraceStartedAt;
    found.locationGraceExpiresAt = input.locationGraceExpiresAt;
    found.verifiedLineId = input.verifiedLineId;
    found.verifiedStationId = input.verifiedStationId;
    found.verifiedStationName = input.verifiedStationName;
    if (input.revokedAt !== undefined) {
      found.revokedAt = input.revokedAt;
    }
    if (input.revocationReason !== undefined) {
      found.revocationReason = input.revocationReason;
    }

    return { updated: true, session: { ...found } };
  }

  async updateViolationCount(sessionId: string, violationCount: number): Promise<void> {
    const found = this.sessions.get(sessionId);
    if (found) {
      found.violationCount = violationCount;
    }
  }

  async suspendSession(input: {
    sessionId: string;
    suspendedUntil: Date;
    violationCount: number;
  }): Promise<void> {
    const found = this.sessions.get(input.sessionId);
    if (!found) {
      return;
    }
    if (
      found.status === 'ACCESS_REVOKED' ||
      found.status === 'REVOKED' ||
      found.status === 'EXPIRED'
    ) {
      return;
    }

    found.status = 'SUSPENDED';
    found.suspendedUntil = input.suspendedUntil;
    found.violationCount = input.violationCount;
    found.consecutiveLocationSuccessCount = 0;
    found.lastVerifiedAt = null;
    found.locationGraceStartedAt = null;
    found.locationGraceExpiresAt = null;
    found.verifiedLineId = null;
    found.verifiedStationId = null;
    found.verifiedStationName = null;
  }

  async clearSessionSuspension(input: {
    sessionId: string;
    nextStatus: StoredPassengerSession['status'];
  }): Promise<void> {
    const found = this.sessions.get(input.sessionId);
    if (!found || found.status !== 'SUSPENDED') {
      return;
    }

    found.status = input.nextStatus;
    found.suspendedUntil = null;
  }
}
