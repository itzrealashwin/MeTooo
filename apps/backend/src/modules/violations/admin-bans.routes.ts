import { Router, type RequestHandler } from 'express';
import type { AppEnv } from '../../config/env.js';
import { createAdminAuthMiddleware } from '../../middleware/admin-auth.middleware.js';
import { validateRequest } from '../../middleware/validation.middleware.js';
import { asyncHandler } from '../../shared/utils/async-handler.js';
import type { AccessBanService } from './access-ban.service.js';
import type { AccessViolationService } from './access-violation.service.js';
import { AdminBansController } from './admin-bans.controller.js';
import {
  banIdParamsSchema,
  listViolationsQuerySchema,
  paginationQuerySchema,
  revokeBanBodySchema,
} from './admin-bans.schema.js';

export function createAdminBansRouter(options: {
  env: AppEnv;
  banService: AccessBanService;
  violationService: AccessViolationService;
  adminAuthMiddleware?: RequestHandler;
  now?: () => Date;
}): Router {
  const router = Router();
  const requireAdmin =
    options.adminAuthMiddleware ?? createAdminAuthMiddleware({ env: options.env });
  const controller = new AdminBansController(
    options.banService,
    options.violationService,
    options.now,
  );

  router.use(requireAdmin);

  router.get(
    '/access-bans',
    validateRequest({ query: paginationQuerySchema }),
    asyncHandler(controller.listActiveBans),
  );

  router.get(
    '/access-violations',
    validateRequest({ query: listViolationsQuerySchema }),
    asyncHandler(controller.listViolations),
  );

  router.get(
    '/access-bans/:id',
    validateRequest({ params: banIdParamsSchema }),
    asyncHandler(controller.getBanById),
  );

  router.post(
    '/access-bans/:id/revoke',
    validateRequest({ params: banIdParamsSchema, body: revokeBanBodySchema }),
    asyncHandler(controller.revokeBan),
  );

  return router;
}
