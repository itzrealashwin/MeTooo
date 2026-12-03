import { createHmac, randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import type { AppEnv } from '../../config/env.js';
import { AppError } from '../../shared/errors/app-error.js';
import type { SessionRepository } from '../sessions/sessions.repository.js';
import type {
  PaginatedResult,
  StoredAccessBan,
  StoredAccessViolation,
  ViolationsRepository,
} from './violations.repository.js';

export interface SuspensionStatusSummary {
  suspended: boolean;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED' | 'NONE';
  banId: string | null;
  reason: string | null;
  startedAt: string | null;
  expiresAt: string | null;
  remainingMs: number;
  serverTime: string;
}

export function deriveSupportingIdentityReference(
  ipAddress: string | undefined,
  ipHmacSecret: string,
): string | null {
  if (!ipAddress || ipAddress.trim().length === 0) {
    return null;
  }
  return createHmac('sha256', ipHmacSecret).update(ipAddress.trim(), 'utf8').digest('hex');
}

export class AccessBanService {
  constructor(
    private readonly violationsRepository: ViolationsRepository,
    private readonly sessionRepository: SessionRepository,
    private readonly env: AppEnv,
    private readonly logger: Logger,
  ) {}

  async getActiveBan(sessionId: string, now: Date = new Date()): Promise<StoredAccessBan | null> {
    const active = await this.violationsRepository.findActiveBanBySessionId(sessionId);
    if (!active) {
      return null;
    }

    if (active.expiresAt.getTime() <= now.getTime()) {
      await this.expireSuspension(active.banId, active.sessionId);
      return null;
    }

    return active;
  }

  async isSuspended(sessionId: string, now: Date = new Date()): Promise<boolean> {
    const active = await this.getActiveBan(sessionId, now);
    return active !== null;
  }

  async createSuspension(input: {
    sessionId: string;
    associatedIdentityReference: string | null;
    violationCount: number;
    reason?: string;
    now?: Date;
  }): Promise<StoredAccessBan> {
    const now = input.now ?? new Date();
    const durationMs = this.env.SUSPENSION_DURATION_HOURS * 3_600_000;
    const expiresAt = new Date(now.getTime() + durationMs);
    const reason = input.reason ?? 'MAX_VIOLATIONS_REACHED';

    const { created, ban } = await this.violationsRepository.createActiveBanAtomic({
      banId: randomUUID(),
      sessionId: input.sessionId,
      associatedIdentityReference: input.associatedIdentityReference,
      reason,
      violationCount: input.violationCount,
      startedAt: now,
      expiresAt,
    });

    // If an old expired ban was still marked ACTIVE, expire it and replace cleanly.
    if (!created && ban.expiresAt.getTime() <= now.getTime()) {
      await this.expireSuspension(ban.banId, ban.sessionId);
      return this.createSuspension(input);
    }

    await this.sessionRepository.suspendSession({
      sessionId: input.sessionId,
      suspendedUntil: ban.expiresAt,
      violationCount: input.violationCount,
    });

    if (created) {
      this.logger.warn(
        {
          banId: ban.banId,
          sessionId: input.sessionId,
          violationCount: input.violationCount,
          expiresAt: ban.expiresAt.toISOString(),
        },
        'Passenger session automatically suspended after reaching violation threshold',
      );
    }

    return ban;
  }

  async expireSuspension(banId: string, sessionId?: string): Promise<StoredAccessBan | null> {
    const expiredBan = await this.violationsRepository.expireBan(banId);
    const targetSessionId = sessionId ?? expiredBan?.sessionId;

    if (targetSessionId) {
      await this.sessionRepository.clearSessionSuspension({
        sessionId: targetSessionId,
        // Never mark passenger ACTIVE on suspension expiry; require fresh Metro verification.
        nextStatus: 'LOCATION_UNVERIFIED',
      });
    }

    return expiredBan;
  }

  async revokeSuspension(
    banId: string,
    input: { adminId: string; reason: string; now?: Date },
  ): Promise<StoredAccessBan> {
    const now = input.now ?? new Date();
    const existing = await this.violationsRepository.findBanById(banId);

    if (!existing) {
      throw AppError.notFound('Access ban record not found', 'BAN_NOT_FOUND');
    }

    if (existing.revokedAt !== null || existing.status === 'REVOKED') {
      return existing;
    }

    const revoked = await this.violationsRepository.revokeBan({
      banId,
      adminId: input.adminId,
      reason: input.reason,
      revokedAt: now,
    });

    if (!revoked) {
      const latest = await this.violationsRepository.findBanById(banId);
      if (latest) {
        return latest;
      }
      throw AppError.notFound('Access ban record not found', 'BAN_NOT_FOUND');
    }

    await this.sessionRepository.clearSessionSuspension({
      sessionId: existing.sessionId,
      nextStatus: 'LOCATION_UNVERIFIED',
    });

    this.logger.info(
      {
        banId,
        sessionId: existing.sessionId,
        adminId: input.adminId,
        reason: input.reason,
      },
      'Access ban revoked by administrator',
    );

    return revoked;
  }

  async getSuspensionStatus(
    sessionId: string,
    now: Date = new Date(),
  ): Promise<SuspensionStatusSummary> {
    const latest = await this.violationsRepository.findLatestBanBySessionId(sessionId);

    if (!latest) {
      return {
        suspended: false,
        status: 'NONE',
        banId: null,
        reason: null,
        startedAt: null,
        expiresAt: null,
        remainingMs: 0,
        serverTime: now.toISOString(),
      };
    }

    if (latest.status === 'REVOKED' || latest.revokedAt !== null) {
      return {
        suspended: false,
        status: 'REVOKED',
        banId: latest.banId,
        reason: latest.reason,
        startedAt: latest.startedAt.toISOString(),
        expiresAt: latest.expiresAt.toISOString(),
        remainingMs: 0,
        serverTime: now.toISOString(),
      };
    }

    if (latest.status === 'EXPIRED' || latest.expiresAt.getTime() <= now.getTime()) {
      if (latest.status === 'ACTIVE') {
        await this.expireSuspension(latest.banId, latest.sessionId);
      }

      return {
        suspended: false,
        status: 'EXPIRED',
        banId: latest.banId,
        reason: latest.reason,
        startedAt: latest.startedAt.toISOString(),
        expiresAt: latest.expiresAt.toISOString(),
        remainingMs: 0,
        serverTime: now.toISOString(),
      };
    }

    return {
      suspended: true,
      status: 'ACTIVE',
      banId: latest.banId,
      reason: latest.reason,
      startedAt: latest.startedAt.toISOString(),
      expiresAt: latest.expiresAt.toISOString(),
      remainingMs: Math.max(0, latest.expiresAt.getTime() - now.getTime()),
      serverTime: now.toISOString(),
    };
  }

  async listActiveBans(input: {
    page: number;
    limit: number;
    now?: Date;
  }): Promise<PaginatedResult<StoredAccessBan>> {
    return this.violationsRepository.listActiveBans({
      page: input.page,
      limit: input.limit,
      now: input.now ?? new Date(),
    });
  }

  async getBanWithViolations(banId: string): Promise<{
    ban: StoredAccessBan;
    violations: PaginatedResult<StoredAccessViolation>;
  }> {
    const ban = await this.violationsRepository.findBanById(banId);
    if (!ban) {
      throw AppError.notFound('Access ban record not found', 'BAN_NOT_FOUND');
    }

    const violations = await this.violationsRepository.listViolations({
      sessionId: ban.sessionId,
      page: 1,
      limit: 50,
    });

    return { ban, violations };
  }
}
