import { Router } from 'express';
import {
  passengerSessionMiddleware,
  requireMetroVerified,
} from '../../middleware/passenger-session.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { asyncHandler } from '../../shared/utils/async-handler.js';
import { JourneyController } from './journey.controller.js';
import {
  createJourneyBodySchema,
  devSimulateInterchangeBodySchema,
  devSimulateTrainMatchBodySchema,
  journeyIdParamsSchema,
} from './journey.schemas.js';
import type { JourneyService } from './journey.service.js';

export function createJourneyRouter(options: {
  journeyService: JourneyService;
  enableDevTriggers?: boolean;
}): Router {
  const { journeyService, enableDevTriggers = false } = options;
  const router = Router();
  const controller = new JourneyController(journeyService);

  router.use(passengerSessionMiddleware);

  router.post(
    '/',
    requireMetroVerified,
    validateRequest({ body: createJourneyBodySchema }),
    asyncHandler(controller.createJourney),
  );

  router.get('/current', asyncHandler(controller.getCurrentJourney));

  router.post(
    '/:id/transfer/confirm',
    validateRequest({ params: journeyIdParamsSchema }),
    asyncHandler(controller.confirmTransfer),
  );

  router.post(
    '/:id/cancel',
    validateRequest({ params: journeyIdParamsSchema }),
    asyncHandler(controller.cancelJourney),
  );

  router.post(
    '/:id/complete',
    validateRequest({ params: journeyIdParamsSchema }),
    asyncHandler(controller.completeJourney),
  );

  if (enableDevTriggers) {
    router.post(
      '/:id/dev/simulate-train-match',
      validateRequest({
        params: journeyIdParamsSchema,
        body: devSimulateTrainMatchBodySchema,
      }),
      asyncHandler(controller.devSimulateTrainMatch),
    );

    router.post(
      '/:id/dev/simulate-interchange',
      validateRequest({
        params: journeyIdParamsSchema,
        body: devSimulateInterchangeBodySchema,
      }),
      asyncHandler(controller.devSimulateInterchange),
    );
  }

  return router;
}
