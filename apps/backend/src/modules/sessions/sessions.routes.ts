import { Router } from 'express';
import type { Logger } from 'pino';
import type { AppEnv } from '../../config/env.js';
import { createSessionAuthMiddleware } from '../../middleware/session-auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { asyncHandler } from '../../shared/utils/async-handler.js';
import type { AccessBanService } from '../violations/access-ban.service.js';
import { SessionsController } from './sessions.controller.js';
import { MongooseSessionRepository, type SessionRepository } from './sessions.repository.js';
import { createSessionBodySchema } from './sessions.schema.js';
import { SessionsService } from './sessions.service.js';

export function createSessionsRouter(options: {
  env: AppEnv;
  logger: Logger;
  repository?: SessionRepository;
  banService?: AccessBanService;
  now?: () => Date;
}): Router {
  const router = Router();
  const repository = options.repository ?? new MongooseSessionRepository();
  const service = new SessionsService(repository, options.env, options.logger, {
    banService: options.banService,
    now: options.now,
  });
  const controller = new SessionsController(service, options.env, options.now);
  const requireSession = createSessionAuthMiddleware({
    env: options.env,
    repository,
    banService: options.banService,
    now: options.now,
  });

  router.post(
    '/',
    validateRequest({ body: createSessionBodySchema }),
    asyncHandler(controller.createSession),
  );

  router.get('/me', requireSession, controller.restoreSession);

  router.get('/me/suspension', asyncHandler(controller.getSuspensionStatus));

  router.post('/me/heartbeat', requireSession, controller.heartbeat);

  router.post('/me/logout', asyncHandler(controller.logout));

  return router;
}
