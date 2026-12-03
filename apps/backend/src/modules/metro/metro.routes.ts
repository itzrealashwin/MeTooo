import { Router } from 'express';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { asyncHandler } from '../../shared/utils/async-handler.js';
import { MetroController } from './metro.controller.js';
import { listStationsQuerySchema, routePreviewQuerySchema } from './metro.schemas.js';
import type { MetroService } from './metro.service.js';

export function createMetroRouter(metroService: MetroService): Router {
  const router = Router();
  const controller = new MetroController(metroService);

  router.get(
    '/stations',
    validateRequest({ query: listStationsQuerySchema }),
    asyncHandler(controller.getStations),
  );

  router.get(
    '/routes/preview',
    validateRequest({ query: routePreviewQuerySchema }),
    asyncHandler(controller.previewRoute),
  );

  return router;
}
