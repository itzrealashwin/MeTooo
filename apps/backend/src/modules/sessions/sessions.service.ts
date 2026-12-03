import type { Logger } from 'pino';
import type { AppEnv } from '../../config/env.js';
import { AppError } from '../../shared/errors/app-error.js';
import { formatSessionCookieToken } from '../../shared/utils/cookies.js';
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
} from './session-crypto.js';
import type { SessionRepository } from './sessions.repository.js';
import { idempotencyKeySchema } from './sessions.schema.js';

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

export class SessionsService {
  private readonly prohibitedTerms: readonly string[];

  constructor(
    private readonly repository: SessionRepository,
    private readonly env: AppEnv,
    private readonly logger: Logger,
  ) {
    const extraTerms = env.PROHIBITED_DISPLAY_NAMES
      ? parseProhibitedTerms(env.PROHIBITED_DISPLAY_NAMES)
      : [];
    this.prohibitedTerms = [...DEFAULT_PROHIBITED_TERMS, ...extraTerms];
  }

  async createAnonymousSession(input: {
    rawDisplayName: string;
    rawIdempotencyKey: string | undefined;
  }): Promise<CreateSessionOutcome> {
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

    const now = new Date();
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
    const now = new Date();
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
    const createdAt = new Date();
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
