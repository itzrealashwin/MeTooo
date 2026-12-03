import type { AccessBanStatus } from '../../src/modules/violations/access-ban.model.js';
import type { ConfirmedViolationReasonCode } from '../../src/modules/violations/access-violation.model.js';
import type {
  PaginatedResult,
  StoredAccessBan,
  StoredAccessViolation,
  ViolationHistoryFilter,
  ViolationsRepository,
} from '../../src/modules/violations/violations.repository.js';

interface InternalStoredBan extends StoredAccessBan {
  associatedIdentityReference: string | null;
}

export class InMemoryViolationsRepository implements ViolationsRepository {
  public readonly violationsByEventId = new Map<string, StoredAccessViolation>();
  public readonly bansById = new Map<string, InternalStoredBan>();
  private counter = 0;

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
    await Promise.resolve();

    const existing = this.violationsByEventId.get(input.eventId);
    if (existing) {
      return { inserted: false, violation: { ...existing } };
    }

    this.counter += 1;
    const stored: StoredAccessViolation = {
      id: `viol-${this.counter}`,
      sessionId: input.sessionId,
      eventId: input.eventId,
      reasonCode: input.reasonCode,
      verificationReference: input.verificationReference,
      metadata: { ...input.metadata },
      createdAt: input.createdAt,
      expiresAt: input.expiresAt,
    };

    this.violationsByEventId.set(input.eventId, stored);
    return { inserted: true, violation: { ...stored } };
  }

  async countViolationsInWindow(input: {
    sessionId: string;
    windowStart: Date;
    now: Date;
  }): Promise<number> {
    let count = 0;
    for (const v of this.violationsByEventId.values()) {
      if (
        v.sessionId === input.sessionId &&
        v.createdAt.getTime() >= input.windowStart.getTime() &&
        v.createdAt.getTime() <= input.now.getTime()
      ) {
        count += 1;
      }
    }
    return count;
  }

  async listViolations(
    filter: ViolationHistoryFilter,
  ): Promise<PaginatedResult<StoredAccessViolation>> {
    const items = Array.from(this.violationsByEventId.values())
      .filter((v) => {
        if (filter.sessionId && v.sessionId !== filter.sessionId) return false;
        if (filter.reasonCode && v.reasonCode !== filter.reasonCode) return false;
        if (filter.from && v.createdAt.getTime() < filter.from.getTime()) return false;
        if (filter.to && v.createdAt.getTime() > filter.to.getTime()) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());

    const start = (filter.page - 1) * filter.limit;
    return {
      items: items.slice(start, start + filter.limit).map((v) => ({ ...v })),
      total: items.length,
      page: filter.page,
      limit: filter.limit,
    };
  }

  private toPublicBan(ban: InternalStoredBan): StoredAccessBan {
    const { associatedIdentityReference: _ignored, ...rest } = ban;
    return { ...rest };
  }

  async findActiveBanBySessionId(sessionId: string): Promise<StoredAccessBan | null> {
    const found = Array.from(this.bansById.values())
      .filter((b) => b.sessionId === sessionId && b.status === 'ACTIVE' && b.revokedAt === null)
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0];

    return found ? this.toPublicBan(found) : null;
  }

  async findLatestBanBySessionId(sessionId: string): Promise<StoredAccessBan | null> {
    const found = Array.from(this.bansById.values())
      .filter((b) => b.sessionId === sessionId)
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime())[0];

    return found ? this.toPublicBan(found) : null;
  }

  async findBanById(banId: string): Promise<StoredAccessBan | null> {
    const found = this.bansById.get(banId);
    return found ? this.toPublicBan(found) : null;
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
    await Promise.resolve();

    const existingActive = Array.from(this.bansById.values()).find(
      (b) => b.sessionId === input.sessionId && b.status === 'ACTIVE' && b.revokedAt === null,
    );

    if (existingActive) {
      return { created: false, ban: this.toPublicBan(existingActive) };
    }

    this.counter += 1;
    const stored: InternalStoredBan = {
      id: `ban-${this.counter}`,
      banId: input.banId,
      sessionId: input.sessionId,
      associatedIdentityReference: input.associatedIdentityReference,
      reason: input.reason,
      violationCount: input.violationCount,
      status: 'ACTIVE' as AccessBanStatus,
      startedAt: input.startedAt,
      expiresAt: input.expiresAt,
      revokedAt: null,
      revokedReason: null,
      revokedByAdminId: null,
      createdAt: input.startedAt,
      updatedAt: input.startedAt,
    };

    this.bansById.set(stored.banId, stored);
    return { created: true, ban: this.toPublicBan(stored) };
  }

  async expireBan(banId: string): Promise<StoredAccessBan | null> {
    const found = this.bansById.get(banId);
    if (!found) {
      return null;
    }

    if (found.status === 'ACTIVE') {
      found.status = 'EXPIRED';
      found.updatedAt = new Date();
    }

    return this.toPublicBan(found);
  }

  async revokeBan(input: {
    banId: string;
    adminId: string;
    reason: string;
    revokedAt: Date;
  }): Promise<StoredAccessBan | null> {
    const found = this.bansById.get(input.banId);
    if (!found) {
      return null;
    }

    if (found.revokedAt !== null || found.status === 'REVOKED') {
      return this.toPublicBan(found);
    }

    found.status = 'REVOKED';
    found.revokedAt = input.revokedAt;
    found.revokedReason = input.reason;
    found.revokedByAdminId = input.adminId;
    found.updatedAt = input.revokedAt;
    return this.toPublicBan(found);
  }

  async listActiveBans(input: {
    page: number;
    limit: number;
    now: Date;
  }): Promise<PaginatedResult<StoredAccessBan>> {
    const active = Array.from(this.bansById.values())
      .filter(
        (b) =>
          b.status === 'ACTIVE' &&
          b.revokedAt === null &&
          b.expiresAt.getTime() > input.now.getTime(),
      )
      .sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime());

    const start = (input.page - 1) * input.limit;
    return {
      items: active.slice(start, start + input.limit).map((b) => this.toPublicBan(b)),
      total: active.length,
      page: input.page,
      limit: input.limit,
    };
  }
}
