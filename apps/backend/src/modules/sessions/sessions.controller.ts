import type { Request, Response } from 'express';
import type { AppEnv } from '../../config/env.js';
import { sendSuccess } from '../../shared/types/api-response.js';
import type { CreateSessionBody } from './sessions.schema.js';
import type { SessionsService } from './sessions.service.js';

export class SessionsController {
  constructor(
    private readonly sessionsService: SessionsService,
    private readonly env: AppEnv,
  ) {}

  createSession = async (req: Request, res: Response): Promise<void> => {
    const { displayName } = req.body as CreateSessionBody;
    const rawIdempotencyKey = req.header('idempotency-key');

    const outcome = await this.sessionsService.createAnonymousSession({
      rawDisplayName: displayName,
      rawIdempotencyKey,
    });

    if (outcome.cookieToken) {
      res.cookie(this.env.SESSION_COOKIE_NAME, outcome.cookieToken, {
        httpOnly: true,
        secure: this.env.SESSION_COOKIE_SECURE,
        sameSite: this.env.SESSION_COOKIE_SAME_SITE,
        maxAge: this.env.SESSION_MAX_AGE,
        path: '/',
      });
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
}
