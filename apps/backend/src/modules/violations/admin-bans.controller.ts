import type { Request, Response } from 'express';
import { AppError } from '../../shared/errors/app-error.js';
import { sendSuccess } from '../../shared/types/api-response.js';
import type { AccessBanService } from './access-ban.service.js';
import type { AccessViolationService } from './access-violation.service.js';
import type {
  banIdParamsSchema,
  listViolationsQuerySchema,
  paginationQuerySchema,
  revokeBanBodySchema,
} from './admin-bans.schema.js';
import type { z } from 'zod';

export class AdminBansController {
  constructor(
    private readonly banService: AccessBanService,
    private readonly violationService: AccessViolationService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  listActiveBans = async (req: Request, res: Response): Promise<void> => {
    const query = req.query as unknown as z.infer<typeof paginationQuerySchema>;
    const result = await this.banService.listActiveBans({
      page: query.page,
      limit: query.limit,
      now: this.now(),
    });

    sendSuccess(req, res, {
      statusCode: 200,
      code: 'ADMIN_BANS_LISTED',
      message: 'Active access bans retrieved',
      data: result,
    });
  };

  listViolations = async (req: Request, res: Response): Promise<void> => {
    const query = req.query as unknown as z.infer<typeof listViolationsQuerySchema>;
    const result = await this.violationService.getViolationHistory({
      sessionId: query.sessionId,
      reasonCode: query.reasonCode,
      from: query.from,
      to: query.to,
      page: query.page,
      limit: query.limit,
    });

    sendSuccess(req, res, {
      statusCode: 200,
      code: 'ADMIN_VIOLATIONS_LISTED',
      message: 'Access violation history retrieved',
      data: result,
    });
  };

  getBanById = async (req: Request, res: Response): Promise<void> => {
    const { id } = req.params as z.infer<typeof banIdParamsSchema>;
    const details = await this.banService.getBanWithViolations(id);

    sendSuccess(req, res, {
      statusCode: 200,
      code: 'ADMIN_BAN_DETAILS',
      message: 'Access ban details retrieved',
      data: details,
    });
  };

  revokeBan = async (req: Request, res: Response): Promise<void> => {
    if (!req.adminActor) {
      throw AppError.unauthorized(
        'Administrative authentication is required.',
        'ADMIN_AUTHENTICATION_REQUIRED',
      );
    }

    const { id } = req.params as z.infer<typeof banIdParamsSchema>;
    const { reason } = req.body as z.infer<typeof revokeBanBodySchema>;

    const revokedBan = await this.banService.revokeSuspension(id, {
      adminId: req.adminActor.adminId,
      reason,
      now: this.now(),
    });

    sendSuccess(req, res, {
      statusCode: 200,
      code: 'ADMIN_BAN_REVOKED',
      message: 'Access ban revoked successfully',
      data: revokedBan,
    });
  };
}
