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
    };

    this.sessions.set(input.sessionId, stored);
    return { ...stored };
  }

  async findSessionBySessionId(sessionId: string): Promise<StoredPassengerSession | null> {
    const found = this.sessions.get(sessionId);
    return found ? { ...found } : null;
  }

  async touchSessionActivity(sessionId: string, activityAt: Date): Promise<void> {
    const found = this.sessions.get(sessionId);
    if (found) {
      found.lastActivityAt = activityAt;
    }
  }
}
