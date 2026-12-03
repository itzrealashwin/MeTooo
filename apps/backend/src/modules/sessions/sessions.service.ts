import type { Logger } from 'pino';
import type { AppEnv } from '../../config/env.js';
import { AppError } from '../../shared/errors/app-error.js';
import { formatSessionCookieToken } from '../../shared/utils/cookies.js';
import type { AuthenticatedPassengerSession } from '../../shared/types/express.d.js';
import {
  DEFAULT_PROHIBITED_TERMS,
  parseProhibitedTerms,
  validateDisplayName,
} from '../passenger-entry/display-name.validator.js';
import type { SanitizedSessionSnapshot } from './idempotency-record.model.js';
import {
  computeSessionRequestFingerprint,
  generateSessionId,
  generateSessionSecret,
  hashSessionSecret,
  verifySessionSecret,
} from './session-crypto.js';
import { SessionRevocationService } from './session-revocation.service.js';
import type { SessionRepository } from './sessions.repository.js';
import { idempotencyKeySchema } from './sessions.schema.js';
import type {
  AccessBanService,
  SuspensionStatusSummary,
} from '../violations/access-ban.service.js';

const SESSION_CREATE_IDEMPOTENCY_SCOPE = 'POST:/api/sessions';
const IN_PROGRESS_LEASE_MS = 15_000;
const CONCURRENT_POLL_ATTEMPTS = 6;
const CONCURRENT_POLL_INTERVAL_MS = 50;

export interface CreateSessionOutcome {
  isReplay: boolean;
  session: SanitizedSessionSnapshot;
  cookieToken?: string;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface SanitizedSessionVerificationInfo {
  lineId: string | null;
  stationId: string | null;
  stationName: string | null;
  lastVerifiedAt: string | null;
  graceStartedAt: string | null;
  graceExpiresAt: string | null;
}

export interface RestoredSessionSnapshot extends SanitizedSessionSnapshot {
  verification: SanitizedSessionVerificationInfo;
}

export interface HeartbeatSnapshot extends RestoredSessionSnapshot {
  lastActivityAt: string;
  serverTime: string;
}

export class SessionsService {
  private readonly prohibitedTerms: readonly string[];
  private readonly revocationService: SessionRevocationService;
  private readonly banService?: AccessBanService;
  private readonly now: () => Date;

  constructor(
    private readonly repository: SessionRepository,
    private readonly env: AppEnv,
    private readonly logger: Logger,
    options?: {
      banService?: AccessBanService;
      now?: () => Date;
    },
  ) {
    const extraTerms = env.PROHIBITED_DISPLAY_NAMES
      ? parseProhibitedTerms(env.PROHIBITED_DISPLAY_NAMES)
      : [];
    this.prohibitedTerms = [...DEFAULT_PROHIBITED_TERMS, ...extraTerms];
    this.revocationService = new SessionRevocationService(repository, logger);
    this.banService = options?.banService;
    this.now = options?.now ?? (() => new Date());
  }

  private async ensureCookieNotSuspended(
    parsedToken: { sessionId: string; sessionSecret: string } | null | undefined,
    now: Date,
  ): Promise<void> {
    if (!parsedToken) {
      return;
    }

    const existing = await this.repository.findSessionBySessionId(parsedToken.sessionId);
    if (!existing) {
      return;
    }

    const secretValid = verifySessionSecret(
      parsedToken.sessionSecret,
      existing.sessionSecretHash,
      this.env.SESSION_HASH_SECRET,
    );
    if (!secretValid) {
      return;
    }

    if (this.banService) {
      const activeBan = await this.banService.getActiveBan(existing.sessionId, now);
      if (activeBan) {
        throw AppError.forbidden(
          'Access is temporarily suspended. Please wait until your suspension expires.',
          'ACCESS_SUSPENDED',
          {
            banId: activeBan.banId,
            status: 'SUSPENDED',
            reason: activeBan.reason,
            startedAt: activeBan.startedAt.toISOString(),
            expiresAt: activeBan.expiresAt.toISOString(),
            suspendedAt: activeBan.startedAt.toISOString(),
            suspendedUntil: activeBan.expiresAt.toISOString(),
            remainingMs: Math.max(0, activeBan.expiresAt.getTime() - now.getTime()),
            remainingViolations: 0,
            serverTime: now.toISOString(),
          },
          true,
        );
      }
      return;
    }

    if (
      existing.status === 'SUSPENDED' &&
      existing.suspendedUntil !== null &&
      existing.suspendedUntil.getTime() > now.getTime()
    ) {
      throw AppError.forbidden(
        'Access is temporarily suspended. Please wait until your suspension expires.',
        'ACCESS_SUSPENDED',
        {
          status: 'SUSPENDED',
          reason: 'MAX_VIOLATIONS_REACHED',
          expiresAt: existing.suspendedUntil.toISOString(),
          suspendedUntil: existing.suspendedUntil.toISOString(),
          remainingMs: Math.max(0, existing.suspendedUntil.getTime() - now.getTime()),
          remainingViolations: 0,
          serverTime: now.toISOString(),
        },
        true,
      );
    }
  }

  toSanitizedSnapshot(session: AuthenticatedPassengerSession): RestoredSessionSnapshot {
    return {
      sessionId: session.sessionId,
      displayName: session.displayName,
      status: session.status,
      createdAt: session.createdAt.toISOString(),
      expiresAt: session.expiresAt.toISOString(),
      verification: {
        lineId: session.verifiedLineId,
        stationId: session.verifiedStationId,
        stationName: session.verifiedStationName,
        lastVerifiedAt: session.lastVerifiedAt ? session.lastVerifiedAt.toISOString() : null,
        graceStartedAt: session.locationGraceStartedAt
          ? session.locationGraceStartedAt.toISOString()
          : null,
        graceExpiresAt: session.locationGraceExpiresAt
          ? session.locationGraceExpiresAt.toISOString()
          : null,
      },
    };
  }

  buildHeartbeatSnapshot(
    session: AuthenticatedPassengerSession,
    serverTime: Date = this.now(),
  ): HeartbeatSnapshot {
    return {
      ...this.toSanitizedSnapshot(session),
      lastActivityAt: session.lastActivityAt.toISOString(),
      serverTime: serverTime.toISOString(),
    };
  }

  async getSuspensionStatusByCookieToken(
    parsedToken: { sessionId: string; sessionSecret: string } | null,
  ): Promise<
    SuspensionStatusSummary & {
      sessionId: string;
      displayName: string;
    }
  > {
    if (!parsedToken) {
      throw AppError.unauthorized('Session cookie is missing or invalid.', 'SESSION_MISSING');
    }

    const session = await this.repository.findSessionBySessionId(parsedToken.sessionId);
    if (!session) {
      throw AppError.unauthorized('Session is invalid.', 'SESSION_INVALID');
    }

    const secretValid = verifySessionSecret(
      parsedToken.sessionSecret,
      session.sessionSecretHash,
      this.env.SESSION_HASH_SECRET,
    );
    if (!secretValid) {
      throw AppError.unauthorized('Session is invalid.', 'SESSION_INVALID');
    }

    const now = this.now();
    if (this.banService) {
      const summary = await this.banService.getSuspensionStatus(session.sessionId, now);
      return {
        sessionId: session.sessionId,
        displayName: session.displayName,
        ...summary,
      };
    }

    const isStillSuspended =
      session.status === 'SUSPENDED' &&
      (session.suspendedUntil === null || session.suspendedUntil.getTime() > now.getTime());

    return {
      sessionId: session.sessionId,
      displayName: session.displayName,
      suspended: isStillSuspended,
      status: isStillSuspended
        ? 'ACTIVE'
        : session.suspendedUntil && session.suspendedUntil.getTime() <= now.getTime()
          ? 'EXPIRED'
          : 'NONE',
      banId: null,
      reason: isStillSuspended ? 'MAX_VIOLATIONS_REACHED' : null,
      startedAt: null,
      expiresAt: session.suspendedUntil ? session.suspendedUntil.toISOString() : null,
      remainingMs:
        isStillSuspended && session.suspendedUntil
          ? Math.max(0, session.suspendedUntil.getTime() - now.getTime())
          : 0,
      serverTime: now.toISOString(),
    };
  }

  async logoutByCookieToken(
    parsedToken: { sessionId: string; sessionSecret: string } | null,
  ): Promise<void> {
    if (!parsedToken) {
      return;
    }

    const now = this.now();
    await this.ensureCookieNotSuspended(parsedToken, now);

    const session = await this.repository.findSessionBySessionId(parsedToken.sessionId);
    if (!session) {
      return;
    }

    const secretValid = verifySessionSecret(
      parsedToken.sessionSecret,
      session.sessionSecretHash,
      this.env.SESSION_HASH_SECRET,
    );

    if (!secretValid) {
      return;
    }

    await this.revocationService.revokeSession(session.sessionId, 'PASSENGER_LOGOUT');
  }

  async createAnonymousSession(input: {
    rawDisplayName: string;
    rawIdempotencyKey: string | undefined;
    existingCookieToken?: { sessionId: string; sessionSecret: string } | null;
  }): Promise<CreateSessionOutcome> {
    const now = this.now();
    await this.ensureCookieNotSuspended(input.existingCookieToken, now);

    if (!input.rawIdempotencyKey || input.rawIdempotencyKey.trim().length === 0) {
      throw AppError.badRequest(
        'Idempotency-Key header is required for session creation.',
        'IDEMPOTENCY_KEY_MISSING',
      );
    }

    const keyParsed = idempotencyKeySchema.safeParse(input.rawIdempotencyKey);
    if (!keyParsed.success) {
      throw AppError.badRequest(
        keyParsed.error.issues[0]?.message ?? 'Invalid Idempotency-Key header.',
        'IDEMPOTENCY_KEY_INVALID',
      );
    }
    const idempotencyKey = keyParsed.data;

    const validation = validateDisplayName(input.rawDisplayName, {
      prohibitedTerms: this.prohibitedTerms,
    });
    if (!validation.valid) {
      throw AppError.badRequest(validation.message, validation.code);
    }

    const requestFingerprint = computeSessionRequestFingerprint({
      displayName: validation.displayName,
      normalizedDisplayName: validation.normalizedName,
    });

    const lockedUntil = new Date(now.getTime() + IN_PROGRESS_LEASE_MS);
    const idempotencyExpiresAt = new Date(now.getTime() + this.env.IDEMPOTENCY_RETENTION);

    const claim = await this.repository.claimIdempotencyKey({
      scope: SESSION_CREATE_IDEMPOTENCY_SCOPE,
      key: idempotencyKey,
      requestFingerprint,
      lockedUntil,
      expiresAt: idempotencyExpiresAt,
    });

    if (!claim.claimed) {
      return this.handleExistingIdempotencyRecord({
        idempotencyKey,
        requestFingerprint,
        initialRecord: claim.existing,
        validatedDisplayName: validation.displayName,
        normalizedDisplayName: validation.normalizedName,
      });
    }

    return this.executeLockedSessionCreation({
      idempotencyKey,
      displayName: validation.displayName,
      normalizedDisplayName: validation.normalizedName,
    });
  }

  private async handleExistingIdempotencyRecord(input: {
    idempotencyKey: string;
    requestFingerprint: string;
    initialRecord: {
      requestFingerprint: string;
      status: 'IN_PROGRESS' | 'COMPLETED';
      responseSnapshot: SanitizedSessionSnapshot | null;
      lockedUntil: Date;
    };
    validatedDisplayName: string;
    normalizedDisplayName: string;
  }): Promise<CreateSessionOutcome> {
    if (input.initialRecord.requestFingerprint !== input.requestFingerprint) {
      throw AppError.conflict(
        'Idempotency-Key cannot be reused with a different display name.',
        'IDEMPOTENCY_KEY_CONFLICT',
      );
    }

    if (input.initialRecord.status === 'COMPLETED' && input.initialRecord.responseSnapshot) {
      return {
        isReplay: true,
        session: input.initialRecord.responseSnapshot,
      };
    }

    // If a previous process crashed while holding the lock, reclaim it atomically after lease expiry.
    const now = this.now();
    if (input.initialRecord.lockedUntil.getTime() <= now.getTime()) {
      const reclaimed = await this.repository.reclaimStaleIdempotencyKey({
        scope: SESSION_CREATE_IDEMPOTENCY_SCOPE,
        key: input.idempotencyKey,
        requestFingerprint: input.requestFingerprint,
        now,
        lockedUntil: new Date(now.getTime() + IN_PROGRESS_LEASE_MS),
        expiresAt: new Date(now.getTime() + this.env.IDEMPOTENCY_RETENTION),
      });

      if (reclaimed) {
        return this.executeLockedSessionCreation({
          idempotencyKey: input.idempotencyKey,
          displayName: input.validatedDisplayName,
          normalizedDisplayName: input.normalizedDisplayName,
        });
      }
    }

    // Concurrent in-flight duplicate: poll briefly for completion before returning 409.
    for (let attempt = 0; attempt < CONCURRENT_POLL_ATTEMPTS; attempt++) {
      await delay(CONCURRENT_POLL_INTERVAL_MS);
      const latest = await this.repository.getIdempotencyRecord(
        SESSION_CREATE_IDEMPOTENCY_SCOPE,
        input.idempotencyKey,
      );

      if (!latest) {
        break;
      }

      if (latest.requestFingerprint !== input.requestFingerprint) {
        throw AppError.conflict(
          'Idempotency-Key cannot be reused with a different display name.',
          'IDEMPOTENCY_KEY_CONFLICT',
        );
      }

      if (latest.status === 'COMPLETED' && latest.responseSnapshot) {
        return {
          isReplay: true,
          session: latest.responseSnapshot,
        };
      }
    }

    throw AppError.conflict(
      'A session creation request with this Idempotency-Key is already in progress.',
      'SESSION_CREATION_IN_PROGRESS',
    );
  }

  private async executeLockedSessionCreation(input: {
    idempotencyKey: string;
    displayName: string;
    normalizedDisplayName: string;
  }): Promise<CreateSessionOutcome> {
    const createdAt = this.now();
    const expiresAt = new Date(createdAt.getTime() + this.env.SESSION_MAX_AGE);
    const sessionId = generateSessionId();
    const sessionSecret = generateSessionSecret();
    const sessionSecretHash = hashSessionSecret(sessionSecret, this.env.SESSION_HASH_SECRET);

    try {
      const stored = await this.repository.createPassengerSession({
        sessionId,
        sessionSecretHash,
        displayName: input.displayName,
        normalizedDisplayName: input.normalizedDisplayName,
        status: 'LOCATION_CHECK_PENDING',
        createdAt,
        lastActivityAt: createdAt,
        expiresAt,
      });

      const snapshot: SanitizedSessionSnapshot = {
        sessionId: stored.sessionId,
        displayName: stored.displayName,
        status: stored.status,
        createdAt: stored.createdAt.toISOString(),
        expiresAt: stored.expiresAt.toISOString(),
      };

      await this.repository.completeIdempotencyRecord({
        scope: SESSION_CREATE_IDEMPOTENCY_SCOPE,
        key: input.idempotencyKey,
        sessionId: stored.sessionId,
        responseSnapshot: snapshot,
      });

      this.logger.info(
        {
          sessionId: stored.sessionId,
          status: stored.status,
        },
        'Anonymous passenger session created',
      );

      return {
        isReplay: false,
        session: snapshot,
        cookieToken: formatSessionCookieToken(stored.sessionId, sessionSecret),
      };
    } catch (err) {
      await this.repository.releaseIdempotencyRecord(
        SESSION_CREATE_IDEMPOTENCY_SCOPE,
        input.idempotencyKey,
      );
      throw err;
    }
  }
}
