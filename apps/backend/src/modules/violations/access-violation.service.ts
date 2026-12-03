import { randomUUID } from 'node:crypto';
import type { Logger } from 'pino';
import type { AppEnv } from '../../config/env.js';
import { AppError } from '../../shared/errors/app-error.js';
import type {
  ConfirmedOutsideMetroReport,
  OutsideMetroViolationReporter,
  ViolationReportOutcome,
} from '../access/violation-reporter.port.js';
import type { SessionRepository } from '../sessions/sessions.repository.js';
import { AccessBanService } from './access-ban.service.js';
import type { ConfirmedViolationReasonCode } from './access-violation.model.js';
import type {
  PaginatedResult,
  StoredAccessBan,
  StoredAccessViolation,
  ViolationHistoryFilter,
  ViolationsRepository,
} from './violations.repository.js';

const VALID_CONFIRMED_REASON_CODES = new Set<string>(['OUTSIDE_APPROVED_AREA']);

export interface RecordConfirmedViolationInput {
  sessionId: string;
  eventId: string;
  reasonCode: string;
  verificationReference: string;
  occurredAt?: Date;
  associatedIdentityReference?: string | null;
  metadata?: Record<string, string | number | boolean>;
}

export interface ViolationEvaluationResult {
  recorded: boolean;
  duplicate: boolean;
  violationCount: number;
  maxViolations: number;
  remainingViolations: number;
  windowHours: number;
  suspended: boolean;
  ban: StoredAccessBan | null;
}

export class AccessViolationService implements OutsideMetroViolationReporter {
  public readonly banService: AccessBanService;

  constructor(
    private readonly violationsRepository: ViolationsRepository,
    private readonly sessionRepository: SessionRepository,
    private readonly env: AppEnv,
    private readonly logger: Logger,
    banService?: AccessBanService,
  ) {
    this.banService =
      banService ?? new AccessBanService(violationsRepository, sessionRepository, env, logger);
  }

  /**
   * Implements Submodule 1D -> 1E boundary cleanly.
   */
  async reportConfirmedOutsideMetro(
    report: ConfirmedOutsideMetroReport,
  ): Promise<ViolationReportOutcome> {
    const result = await this.recordConfirmedViolation({
      sessionId: report.sessionId,
      eventId: report.eventId ?? randomUUID(),
      reasonCode: report.reasonCode,
      verificationReference: report.verificationReference ?? `verify:${report.sessionId}`,
      occurredAt: report.verifiedAt,
      associatedIdentityReference: report.associatedIdentityReference ?? null,
      metadata: {
        source: 'METRO_PRESENCE_VERIFICATION',
      },
    });

    return {
      recorded: result.recorded,
      duplicate: result.duplicate,
      suspended: result.suspended,
      violationCount: result.violationCount,
      maxViolations: result.maxViolations,
      remainingViolations: result.remainingViolations,
      windowHours: result.windowHours,
      suspendedAt: result.ban ? result.ban.startedAt.toISOString() : null,
      suspendedUntil: result.ban ? result.ban.expiresAt.toISOString() : null,
    };
  }

  async recordConfirmedViolation(
    input: RecordConfirmedViolationInput,
  ): Promise<ViolationEvaluationResult> {
    if (!VALID_CONFIRMED_REASON_CODES.has(input.reasonCode)) {
      throw AppError.badRequest(
        'Invalid confirmed violation reason code.',
        'INVALID_VIOLATION_REASON',
      );
    }

    const session = await this.sessionRepository.findSessionBySessionId(input.sessionId);
    if (!session) {
      throw AppError.notFound('Passenger session not found.', 'SESSION_NOT_FOUND');
    }

    const now = input.occurredAt ?? new Date();
    const existingActiveBan = await this.banService.getActiveBan(input.sessionId, now);
    if (existingActiveBan) {
      return {
        recorded: false,
        duplicate: false,
        violationCount: existingActiveBan.violationCount,
        maxViolations: this.env.MAX_VIOLATIONS,
        remainingViolations: 0,
        windowHours: this.env.VIOLATION_WINDOW_HOURS,
        suspended: true,
        ban: existingActiveBan,
      };
    }

    const retentionMs = this.env.VIOLATION_RETENTION_DAYS * 24 * 3_600_000;
    const { inserted } = await this.violationsRepository.recordViolationIfNew({
      sessionId: input.sessionId,
      eventId: input.eventId,
      reasonCode: input.reasonCode as ConfirmedViolationReasonCode,
      verificationReference: input.verificationReference,
      associatedIdentityReference: input.associatedIdentityReference ?? null,
      metadata: input.metadata ?? {},
      createdAt: now,
      expiresAt: new Date(now.getTime() + retentionMs),
    });

    const evaluation = await this.evaluateSuspension(
      input.sessionId,
      now,
      input.associatedIdentityReference ?? null,
    );

    if (inserted) {
      this.logger.info(
        {
          sessionId: input.sessionId,
          eventId: input.eventId,
          reasonCode: input.reasonCode,
          violationCount: evaluation.violationCount,
          suspended: evaluation.suspended,
        },
        'Confirmed access violation recorded',
      );
    }

    return {
      recorded: inserted,
      duplicate: !inserted,
      ...evaluation,
    };
  }

  async getViolationCount(sessionId: string, now: Date = new Date()): Promise<number> {
    const windowMs = this.env.VIOLATION_WINDOW_HOURS * 3_600_000;
    const windowStart = new Date(now.getTime() - windowMs);

    return this.violationsRepository.countViolationsInWindow({
      sessionId,
      windowStart,
      now,
    });
  }

  async getViolationHistory(
    filter: ViolationHistoryFilter,
  ): Promise<PaginatedResult<StoredAccessViolation>> {
    return this.violationsRepository.listViolations(filter);
  }

  async evaluateSuspension(
    sessionId: string,
    now: Date = new Date(),
    associatedIdentityReference: string | null = null,
  ): Promise<{
    violationCount: number;
    maxViolations: number;
    remainingViolations: number;
    windowHours: number;
    suspended: boolean;
    ban: StoredAccessBan | null;
  }> {
    const count = await this.getViolationCount(sessionId, now);
    await this.sessionRepository.updateViolationCount(sessionId, count);

    const maxViolations = this.env.MAX_VIOLATIONS;
    const remainingViolations = Math.max(0, maxViolations - count);

    if (count >= maxViolations) {
      const ban = await this.suspendPassenger(sessionId, count, now, associatedIdentityReference);
      return {
        violationCount: count,
        maxViolations,
        remainingViolations: 0,
        windowHours: this.env.VIOLATION_WINDOW_HOURS,
        suspended: true,
        ban,
      };
    }

    return {
      violationCount: count,
      maxViolations,
      remainingViolations,
      windowHours: this.env.VIOLATION_WINDOW_HOURS,
      suspended: false,
      ban: null,
    };
  }

  async suspendPassenger(
    sessionId: string,
    violationCount: number,
    now: Date = new Date(),
    associatedIdentityReference: string | null = null,
  ): Promise<StoredAccessBan> {
    return this.banService.createSuspension({
      sessionId,
      associatedIdentityReference,
      violationCount,
      reason: 'MAX_VIOLATIONS_REACHED',
      now,
    });
  }
}
