import { Router } from 'express';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { asyncHandler } from '../../shared/utils/async-handler.js';
import type { NicknameAvailabilityPort } from './nickname-availability.port.js';
import { PassengerEntryController } from './passenger-entry.controller.js';
import { validateDisplayNameBodySchema } from './passenger-entry.schema.js';
import { PassengerEntryService } from './passenger-entry.service.js';

export function createPassengerEntryRouter(options?: {
  extraProhibitedTermsRaw?: string;
  prohibitedTerms?: readonly string[];
  availabilityPort?: NicknameAvailabilityPort;
}): Router {
  const router = Router();
  const service = new PassengerEntryService(options);
  const controller = new PassengerEntryController(service);

  router.post(
    '/validate-name',
    validateRequest({ body: validateDisplayNameBodySchema }),
    asyncHandler(controller.validateName),
  );

  return router;
}
