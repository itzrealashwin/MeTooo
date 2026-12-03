import { Router } from 'express';
import type { Logger } from 'pino';
import type { AppEnv } from '../../config/env.js';
import {
  createSessionAuthMiddleware,
  createVerificationAccessGuard,
} from '../../middleware/session-auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { asyncHandler } from '../../shared/utils/async-handler.js';
import {
  MongooseSessionRepository,
  type SessionRepository,
} from '../sessions/sessions.repository.js';
import { AccessBanService } from '../violations/access-ban.service.js';
import { AccessViolationService } from '../violations/access-violation.service.js';
import {
  MongooseViolationsRepository,
  type ViolationsRepository,
} from '../violations/violations.repository.js';
import { AccessController } from './access.controller.js';
import { reportLocationLostBodySchema, verifyLocationBodySchema } from './access.schema.js';
import { AccessService } from './access.service.js';
import {
  MongooseLocationEventRepository,
  type LocationEventRepository,
} from './location-event.repository.js';
import type { MetroPresenceVerificationService } from './metro-presence-verification.service.js';
import type { OutsideMetroViolationReporter } from './violation-reporter.port.js';

export function createAccessRouter(options: {
  env: AppEnv;
  logger: Logger;
  sessionRepository?: SessionRepository;
  eventRepository?: LocationEventRepository;
  violationsRepository?: ViolationsRepository;
  banService?: AccessBanService;
  verificationService?: MetroPresenceVerificationService;
  violationReporter?: OutsideMetroViolationReporter;
  now?: () => Date;
}): Router {
  const router = Router();
  const sessionRepository = options.sessionRepository ?? new MongooseSessionRepository();
  const eventRepository = options.eventRepository ?? new MongooseLocationEventRepository();
  const shouldUseMongooseViolations =
    !options.sessionRepository || Boolean(options.violationsRepository);
  const violationsRepository =
    options.violationsRepository ??
    (shouldUseMongooseViolations ? new MongooseViolationsRepository() : undefined);
  const banService =
    options.banService ??
    (violationsRepository
      ? new AccessBanService(violationsRepository, sessionRepository, options.env, options.logger)
      : undefined);
  const violationReporter =
    options.violationReporter ??
    (violationsRepository
      ? new AccessViolationService(
          violationsRepository,
          sessionRepository,
          options.env,
          options.logger,
          banService,
        )
      : undefined);

  const service = new AccessService(
    sessionRepository,
    eventRepository,
    options.env,
    options.logger,
    {
      verificationService: options.verificationService,
      violationReporter,
    },
  );

  const controller = new AccessController(service, options.env, options.now);
  const requireSession = createSessionAuthMiddleware({
    env: options.env,
    repository: sessionRepository,
    banService,
    now: options.now,
  });
  const requireVerificationEligible = createVerificationAccessGuard();

  router.post(
    '/verify-location',
    requireSession,
    requireVerificationEligible,
    validateRequest({ body: verifyLocationBodySchema }),
    asyncHandler(controller.verifyLocation),
  );

  router.post(
    '/location-lost',
    requireSession,
    requireVerificationEligible,
    validateRequest({ body: reportLocationLostBodySchema }),
    asyncHandler(controller.reportLocationLost),
  );

  return router;
}
