import type { Request, Response } from 'express';
import type { AppEnv } from '../../config/env.js';
import { AppError } from '../../shared/errors/app-error.js';
import { sendSuccess } from '../../shared/types/api-response.js';
import {
  clearSessionCookie,
  parseCookieHeader,
  parseSessionCookieToken,
  setSessionCookie,
} from '../../shared/utils/cookies.js';
import type { CreateSessionBody } from './sessions.schema.js';
import type { SessionsService } from './sessions.service.js';

export class SessionsController {
  constructor(
    private readonly sessionsService: SessionsService,
    private readonly env: AppEnv,
    private readonly now: () => Date = () => new Date(),
  ) {}

  createSession = async (req: Request, res: Response): Promise<void> => {
    const { displayName } = req.body as CreateSessionBody;
    const rawIdempotencyKey = req.header('idempotency-key');
    const cookies = parseCookieHeader(req.headers.cookie);
    const existingCookieToken = parseSessionCookieToken(cookies[this.env.SESSION_COOKIE_NAME]);

    const outcome = await this.sessionsService.createAnonymousSession({
      rawDisplayName: displayName,
      rawIdempotencyKey,
      existingCookieToken,
    });

    if (outcome.cookieToken) {
      setSessionCookie(res, this.env, outcome.cookieToken);
    }

    sendSuccess(req, res, {
      statusCode: outcome.isReplay ? 200 : 201,
      code: outcome.isReplay ? 'SESSION_ALREADY_CREATED' : 'SESSION_CREATED',
      message: outcome.isReplay
        ? 'Anonymous passenger session already created'
        : 'Anonymous passenger session created',
      data: outcome.session,
    });
  };

  restoreSession = (req: Request, res: Response): void => {
    if (!req.passengerSession) {
      throw AppError.unauthorized('Authentication is required.', 'AUTHENTICATION_REQUIRED');
    }

    sendSuccess(req, res, {
      statusCode: 200,
      code: 'SESSION_RESTORED',
      message: 'Anonymous passenger session restored',
      data: this.sessionsService.toSanitizedSnapshot(req.passengerSession),
    });
  };

  getSuspensionStatus = async (req: Request, res: Response): Promise<void> => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const parsedToken = parseSessionCookieToken(cookies[this.env.SESSION_COOKIE_NAME]);

    const status = await this.sessionsService.getSuspensionStatusByCookieToken(parsedToken);

    sendSuccess(req, res, {
      statusCode: 200,
      code: 'SUSPENSION_STATUS_RETRIEVED',
      message: status.suspended
        ? 'Session is temporarily suspended'
        : 'Session suspension status retrieved',
      data: status,
    });
  };

  heartbeat = (req: Request, res: Response): void => {
    if (!req.passengerSession) {
      throw AppError.unauthorized('Authentication is required.', 'AUTHENTICATION_REQUIRED');
    }

    sendSuccess(req, res, {
      statusCode: 200,
      code: 'HEARTBEAT_SUCCESS',
      message: 'Session heartbeat recorded',
      data: this.sessionsService.buildHeartbeatSnapshot(req.passengerSession, this.now()),
    });
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    const cookies = parseCookieHeader(req.headers.cookie);
    const parsedToken = parseSessionCookieToken(cookies[this.env.SESSION_COOKIE_NAME]);

    await this.sessionsService.logoutByCookieToken(parsedToken);
    clearSessionCookie(res, this.env);

    sendSuccess(req, res, {
      statusCode: 200,
      code: 'LOGOUT_SUCCESS',
      message: 'Anonymous passenger session logged out',
      data: {
        loggedOut: true,
      },
    });
  };
}
