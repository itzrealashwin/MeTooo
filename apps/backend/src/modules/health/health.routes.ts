import { Router } from 'express';
import { asyncHandler } from '../../shared/utils/async-handler.js';
import { HealthController } from './health.controller.js';
import { HealthService, type DatabaseHealthChecker } from './health.service.js';

export function createHealthRouter(options?: {
  checkDb?: DatabaseHealthChecker;
  dbTimeoutMs?: number;
}): Router {
  const router = Router();
  const healthService = new HealthService(options);
  const healthController = new HealthController(healthService);

  router.get('/live', healthController.getLive);
  router.get('/ready', asyncHandler(healthController.getReady));

  return router;
}
