import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { AppEnv } from '../config/env.js';
import { verifySessionSecret } from '../modules/sessions/session-crypto.js';
import {
  MongooseSessionRepository,
  type SessionRepository,
} from '../modules/sessions/sessions.repository.js';
import { AppError } from '../shared/errors/app-error.js';
import { parseCookieHeader, parseSessionCookieToken } from '../shared/utils/cookies.js';

export interface SessionAuthMiddlewareOptions {
  env: AppEnv;
  repository?: SessionRepository;
  now?: () => Date;
}

/**
 * Authenticates an anonymous passenger session strictly via the HttpOnly cookie.
 * Never trusts a sessionId supplied in request body, query, or URL parameters.
 *
 * Separation of concerns:
 * Passing this middleware proves only that the passenger holds a valid, unexpired,
 * non-revoked, non-suspended session. Metro presence authorization (checking
 * `status === 'ACTIVE'`) belongs to subsequent location verification middleware.
 */
export function createSessionAuthMiddleware(options: SessionAuthMiddlewareOptions): RequestHandler {
  const repository = options.repository ?? new MongooseSessionRepository();
  const getNow = options.now ?? (() => new Date());

  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    try {
      const cookies = parseCookieHeader(req.headers.cookie);
      const rawToken = cookies[options.env.SESSION_COOKIE_NAME];

      if (!rawToken) {
        throw AppError.unauthorized('Session cookie is missing.', 'SESSION_MISSING');
      }

      const parsed = parseSessionCookieToken(rawToken);
      if (!parsed) {
        throw AppError.unauthorized('Session cookie is invalid.', 'SESSION_INVALID');
      }

      const session = await repository.findSessionBySessionId(parsed.sessionId);
      if (!session) {
        throw AppError.unauthorized('Session is invalid.', 'SESSION_INVALID');
      }

      const secretValid = verifySessionSecret(
        parsed.sessionSecret,
        session.sessionSecretHash,
        options.env.SESSION_HASH_SECRET,
      );
      if (!secretValid) {
        throw AppError.unauthorized('Session is invalid.', 'SESSION_INVALID');
      }

      const now = getNow();

      if (session.expiresAt.getTime() <= now.getTime()) {
        throw AppError.unauthorized('Session has expired.', 'SESSION_EXPIRED');
      }

      if (session.status === 'REVOKED' || session.revokedAt !== null) {
        throw AppError.unauthorized('Session has been revoked.', 'SESSION_REVOKED');
      }

      if (
        session.status === 'SUSPENDED' ||
        (session.suspendedUntil !== null && session.suspendedUntil.getTime() > now.getTime())
      ) {
        throw AppError.forbidden('Session is currently suspended.', 'SESSION_SUSPENDED');
      }

      await repository.touchSessionActivity(session.sessionId, now);

      req.passengerSession = {
        id: session.id,
        sessionId: session.sessionId,
        displayName: session.displayName,
        normalizedDisplayName: session.normalizedDisplayName,
        status: session.status,
        createdAt: session.createdAt,
        lastActivityAt: now,
        expiresAt: session.expiresAt,
        violationCount: session.violationCount,
      };

      next();
    } catch (err) {
      next(err);
    }
  };
}
