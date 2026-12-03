import type { Request, Response } from 'express';
import { sendSuccess } from '../../shared/types/api-response.js';
import type { MetroLineId } from './metro.types.js';
import type { MetroService } from './metro.service.js';

export class MetroController {
  private readonly metroService: MetroService;

  constructor(metroService: MetroService) {
    this.metroService = metroService;
  }

  getStations = async (req: Request, res: Response): Promise<void> => {
    const { q, line } = req.query as { q?: string; line?: MetroLineId };
    const result = await this.metroService.listOpenStations({ q, line });

    sendSuccess(req, res, {
      message: 'Operational metro stations retrieved',
      data: result,
    });
  };

  previewRoute = async (req: Request, res: Response): Promise<void> => {
    const { from, to } = req.query as { from: string; to: string };
    const route = await this.metroService.previewRoute(from, to);

    sendSuccess(req, res, {
      message: 'Metro route preview calculated',
      data: route,
    });
  };
}
