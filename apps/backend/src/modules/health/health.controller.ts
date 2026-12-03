import type { Request, Response } from 'express';
import { sendError, sendSuccess } from '../../shared/types/api-response.js';
import type { HealthService } from './health.service.js';

export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  getLive = (req: Request, res: Response): void => {
    const liveness = this.healthService.getLivenessStatus();

    sendSuccess(req, res, {
      statusCode: 200,
      message: 'Backend process is alive',
      data: liveness,
    });
  };

  getReady = async (req: Request, res: Response): Promise<void> => {
    const readiness = await this.healthService.getReadinessStatus();

    if (!readiness.ready) {
      sendError(req, res, {
        statusCode: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'Backend dependencies are not ready',
      });
      return;
    }

    sendSuccess(req, res, {
      statusCode: 200,
      message: 'Backend is ready to serve requests',
      data: readiness,
    });
  };
}
