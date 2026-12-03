import type { Request, Response } from 'express';
import { sendSuccess } from '../../shared/types/api-response.js';
import type { ValidateDisplayNameBody } from './passenger-entry.schema.js';
import type { PassengerEntryService } from './passenger-entry.service.js';

export class PassengerEntryController {
  constructor(private readonly passengerEntryService: PassengerEntryService) {}

  validateName = async (req: Request, res: Response): Promise<void> => {
    const { displayName } = req.body as ValidateDisplayNameBody;
    const result = await this.passengerEntryService.validateEntryDisplayName(displayName);

    sendSuccess(req, res, {
      statusCode: 200,
      message: 'Display name is valid',
      data: result,
    });
  };
}
