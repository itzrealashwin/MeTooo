import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { AppEnv } from '../config/env.js';
import { verifySessionSecret } from '../modules/sessions/session-crypto.js';
import {
  MongooseSessionRepository,
  type SessionRepository,
} from '../modules/sessions/sessions.repository.js';
import type { AccessBanService } from '../modules/violations/access-ban.service.js';
import { AppError } from '../shared/errors/app-error.js';
import {
  clearSessionCookie,
  parseCookieHeader,
  parseSessionCookieToken,
} from '../shared/utils/cookies.js';

export interface SessionAuthMiddlewareOptions {
  env: AppEnv;
  repository?: SessionRepository;
  banService?: AccessBanService;
  now?: () => Date;
}

/**
 * Authenticates an anonymous passenger session strictly via the HttpOnly cookie.
 * Never trusts a sessionId supplied in request body, query, or URL parameters.
 *
 * Separation of concerns:
 * Passing this middleware proves only that the passenger holds a valid, unexpired,
 * non-revoked, non-suspended session. Metro presence authorization (checking
 * `status === 'ACTIVE'`) is enforced separately by `createMetroAccessGuard`.
 */
export function createSessionAuthMiddleware(options: SessionAuthMiddlewareOptions): RequestHandler {
  const repository = options.repository ?? new MongooseSessionRepository();
  const getNow = options.now ?? (() => new Date());

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const cookies = parseCookieHeader(req.headers.cookie);
      const rawToken = cookies[options.env.SESSION_COOKIE_NAME];

      if (!rawToken) {
        throw AppError.unauthorized('Session cookie is missing.', 'SESSION_MISSING');
      }

      const parsed = parseSessionCookieToken(rawToken);
      if (!parsed) {
        clearSessionCookie(res, options.env);
        throw AppError.unauthorized('Session cookie is invalid.', 'SESSION_INVALID');
      }

      const session = await repository.findSessionBySessionId(parsed.sessionId);
      if (!session) {
        clearSessionCookie(res, options.env);
        throw AppError.unauthorized('Session is invalid.', 'SESSION_INVALID');
      }

      const secretValid = verifySessionSecret(
        parsed.sessionSecret,
        session.sessionSecretHash,
        options.env.SESSION_HASH_SECRET,
      );
      if (!secretValid) {
        clearSessionCookie(res, options.env);
        throw AppError.unauthorized('Session is invalid.', 'SESSION_INVALID');
      }

      const now = getNow();

      if (
        session.status === 'ACCESS_REVOKED' ||
        session.status === 'REVOKED' ||
        session.revokedAt !== null
      ) {
        clearSessionCookie(res, options.env);
        throw AppError.unauthorized('Session has been revoked.', 'SESSION_REVOKED');
      }

      if (options.banService) {
        const activeBan = await options.banService.getActiveBan(session.sessionId, now);
        if (activeBan) {
          throw AppError.forbidden(
            'Session is currently suspended.',
            'SESSION_SUSPENDED',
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
      }

      let currentSession = session;

      if (currentSession.status === 'SUSPENDED' || currentSession.suspendedUntil !== null) {
        if (
          currentSession.suspendedUntil !== null &&
          currentSession.suspendedUntil.getTime() > now.getTime()
        ) {
          throw AppError.forbidden(
            'Session is currently suspended.',
            'SESSION_SUSPENDED',
            {
              status: 'SUSPENDED',
              reason: 'MAX_VIOLATIONS_REACHED',
              expiresAt: currentSession.suspendedUntil.toISOString(),
              suspendedUntil: currentSession.suspendedUntil.toISOString(),
              remainingMs: Math.max(0, currentSession.suspendedUntil.getTime() - now.getTime()),
              remainingViolations: 0,
              serverTime: now.toISOString(),
            },
            true,
          );
        }

        if (
          currentSession.status === 'SUSPENDED' &&
          currentSession.suspendedUntil === null &&
          !options.banService
        ) {
          throw AppError.forbidden('Session is currently suspended.', 'SESSION_SUSPENDED');
        }

        if (currentSession.status === 'SUSPENDED') {
          await repository.clearSessionSuspension({
            sessionId: currentSession.sessionId,
            nextStatus: 'LOCATION_UNVERIFIED',
          });
          currentSession = {
            ...currentSession,
            status: 'LOCATION_UNVERIFIED',
            suspendedUntil: null,
          };
        }
      }

      const idleTimeoutMs = options.env.SESSION_IDLE_TIMEOUT_MS;
      const idleExpired =
        idleTimeoutMs > 0 &&
        now.getTime() - currentSession.lastActivityAt.getTime() >= idleTimeoutMs;

      if (
        currentSession.status === 'EXPIRED' ||
        currentSession.expiresAt.getTime() <= now.getTime() ||
        idleExpired
      ) {
        await repository.markSessionExpired(currentSession.sessionId);
        clearSessionCookie(res, options.env);
        throw AppError.unauthorized('Session has expired.', 'SESSION_EXPIRED');
      }

      const touched = await repository.touchSessionActivity(currentSession.sessionId, now);
      if (!touched) {
        // Re-read to report exact concurrent state transition (e.g., concurrent logout or expiry).
        const latest = await repository.findSessionBySessionId(currentSession.sessionId);
        if (latest && (latest.status === 'ACCESS_REVOKED' || latest.status === 'REVOKED')) {
          clearSessionCookie(res, options.env);
          throw AppError.unauthorized('Session has been revoked.', 'SESSION_REVOKED');
        }
        if (latest && latest.status === 'SUSPENDED') {
          throw AppError.forbidden('Session is currently suspended.', 'SESSION_SUSPENDED');
        }
        clearSessionCookie(res, options.env);
        throw AppError.unauthorized('Session has expired.', 'SESSION_EXPIRED');
      }

      const staleAfterMs = options.env.LOCATION_STALE_AFTER_SECONDS * 1000;
      const gracePeriodMs = options.env.LOCATION_GRACE_PERIOD_SECONDS * 1000;

      // Enforce server-side stale GPS -> LOCATION_UNVERIFIED and grace period expiry.
      if (
        currentSession.status === 'ACTIVE' &&
        currentSession.lastVerifiedAt !== null &&
        now.getTime() - currentSession.lastVerifiedAt.getTime() >= staleAfterMs
      ) {
        const graceExpiresAt = new Date(now.getTime() + gracePeriodMs);
        const transitioned = await repository.updateLocationVerificationState({
          sessionId: currentSession.sessionId,
          nextStatus: 'LOCATION_UNVERIFIED',
          lastVerifiedAt: currentSession.lastVerifiedAt,
          consecutiveLocationSuccessCount: 0,
          locationGraceStartedAt: now,
          locationGraceExpiresAt: graceExpiresAt,
          verifiedLineId: currentSession.verifiedLineId,
          verifiedStationId: currentSession.verifiedStationId,
          verifiedStationName: currentSession.verifiedStationName,
        });
        if (transitioned.updated && transitioned.session) {
          currentSession = transitioned.session;
        }
      }

      if (
        currentSession.status === 'LOCATION_UNVERIFIED' &&
        currentSession.locationGraceExpiresAt !== null &&
        now.getTime() >= currentSession.locationGraceExpiresAt.getTime() &&
        options.env.LOCATION_REVOKE_ON_GRACE_EXPIRY
      ) {
        await repository.updateLocationVerificationState({
          sessionId: currentSession.sessionId,
          nextStatus: 'ACCESS_REVOKED',
          lastVerifiedAt: currentSession.lastVerifiedAt,
          consecutiveLocationSuccessCount: 0,
          locationGraceStartedAt: null,
          locationGraceExpiresAt: null,
          verifiedLineId: null,
          verifiedStationId: null,
          verifiedStationName: null,
          revokedAt: now,
          revocationReason: 'LOCATION_GRACE_PERIOD_EXPIRED',
        });
        clearSessionCookie(res, options.env);
        throw AppError.unauthorized(
          'Location verification grace period expired.',
          'SESSION_REVOKED',
        );
      }

      req.passengerSession = {
        id: currentSession.id,
        sessionId: currentSession.sessionId,
        displayName: currentSession.displayName,
        normalizedDisplayName: currentSession.normalizedDisplayName,
        status: currentSession.status,
        createdAt: currentSession.createdAt,
        lastActivityAt: now,
        expiresAt: currentSession.expiresAt,
        violationCount: currentSession.violationCount,
        lastVerifiedAt: currentSession.lastVerifiedAt,
        lastClientLocationTimestamp: currentSession.lastClientLocationTimestamp,
        consecutiveLocationSuccessCount: currentSession.consecutiveLocationSuccessCount,
        locationGraceStartedAt: currentSession.locationGraceStartedAt,
        locationGraceExpiresAt: currentSession.locationGraceExpiresAt,
        verifiedLineId: currentSession.verifiedLineId,
        verifiedStationId: currentSession.verifiedStationId,
        verifiedStationName: currentSession.verifiedStationName,
      };

      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * Authorization guard for Metro-verified passenger endpoints (Submodule 1D+).
 * Rejects unverified sessions (`LOCATION_CHECK_PENDING`, `LOCATION_UNVERIFIED`)
 * with `403 ACCESS_VERIFICATION_REQUIRED`.
 */
export function createMetroAccessGuard(): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const session = req.passengerSession;

    if (!session) {
      next(AppError.unauthorized('Authentication is required.', 'AUTHENTICATION_REQUIRED'));
      return;
    }

    if (session.status === 'LOCATION_CHECK_PENDING' || session.status === 'LOCATION_UNVERIFIED') {
      next(
        AppError.forbidden(
          'Metro presence verification is required to access this feature.',
          'ACCESS_VERIFICATION_REQUIRED',
        ),
      );
      return;
    }

    if (session.status === 'SUSPENDED') {
      next(
        AppError.forbidden(
          'Access is currently suspended.',
          'ACCESS_SUSPENDED',
          { status: 'SUSPENDED', remainingViolations: 0 },
          true,
        ),
      );
      return;
    }

    if (session.status === 'ACCESS_REVOKED' || session.status === 'REVOKED') {
      next(AppError.unauthorized('Session has been revoked.', 'SESSION_REVOKED'));
      return;
    }

    if (session.status === 'EXPIRED') {
      next(AppError.unauthorized('Session has expired.', 'SESSION_EXPIRED'));
      return;
    }

    if (session.status !== 'ACTIVE') {
      next(
        AppError.forbidden(
          'Metro presence verification is required to access this feature.',
          'ACCESS_VERIFICATION_REQUIRED',
        ),
      );
      return;
    }

    next();
  };
}

/**
 * Guard for Metro verification endpoints (Submodule 1D) that allows
 * authenticated passengers whose status is pending, unverified, or active.
 */
export function createVerificationAccessGuard(): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const session = req.passengerSession;

    if (!session) {
      next(AppError.unauthorized('Authentication is required.', 'AUTHENTICATION_REQUIRED'));
      return;
    }

    if (
      session.status !== 'LOCATION_CHECK_PENDING' &&
      session.status !== 'LOCATION_UNVERIFIED' &&
      session.status !== 'ACTIVE'
    ) {
      next(
        AppError.forbidden(
          'Session is not eligible for Metro verification.',
          'ACCESS_VERIFICATION_REQUIRED',
        ),
      );
      return;
    }

    next();
  };
}
