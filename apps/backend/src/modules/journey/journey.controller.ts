import type { Request, Response } from 'express';
import { sendSuccess } from '../../shared/types/api-response.js';
import type { JourneyService } from './journey.service.js';

export class JourneyController {
  private readonly journeyService: JourneyService;

  constructor(journeyService: JourneyService) {
    this.journeyService = journeyService;
  }

  createJourney = async (req: Request, res: Response): Promise<void> => {
    const passengerId = req.passengerSession!.passengerId;
    const { fromStationId, toStationId } = req.body as {
      fromStationId: string;
      toStationId: string;
    };
    const idempotencyKey = req.header('idempotency-key')?.trim() || undefined;

    const { journey, replayed } = await this.journeyService.createJourney({
      passengerId,
      fromStationId,
      toStationId,
      idempotencyKey,
    });

    sendSuccess(req, res, {
      statusCode: 201,
      message: replayed
        ? 'Journey retrieved from idempotency cache'
        : 'Journey created successfully',
      data: { journey, replayed },
    });
  };

  getCurrentJourney = async (req: Request, res: Response): Promise<void> => {
    const passengerId = req.passengerSession!.passengerId;
    const journey = await this.journeyService.getCurrentJourney(passengerId);

    sendSuccess(req, res, {
      message: journey ? 'Active journey retrieved' : 'No active journey found',
      data: { journey },
    });
  };

  confirmTransfer = async (req: Request, res: Response): Promise<void> => {
    const passengerId = req.passengerSession!.passengerId;
    const journeyId = req.params.id as string;
    const idempotencyKey = req.header('idempotency-key')?.trim() || undefined;

    const { journey, replayed } = await this.journeyService.confirmTransfer({
      passengerId,
      journeyId,
      idempotencyKey,
    });

    sendSuccess(req, res, {
      message: replayed
        ? 'Transfer confirmation retrieved from idempotency cache'
        : 'Transfer confirmed; awaiting next train match',
      data: { journey, replayed },
    });
  };

  cancelJourney = async (req: Request, res: Response): Promise<void> => {
    const passengerId = req.passengerSession!.passengerId;
    const journeyId = req.params.id as string;
    const journey = await this.journeyService.cancelJourney(passengerId, journeyId);

    sendSuccess(req, res, {
      message: 'Journey cancelled',
      data: { journey },
    });
  };

  completeJourney = async (req: Request, res: Response): Promise<void> => {
    const passengerId = req.passengerSession!.passengerId;
    const journeyId = req.params.id as string;
    const journey = await this.journeyService.completeJourney(passengerId, journeyId);

    sendSuccess(req, res, {
      message: 'Journey completed',
      data: { journey },
    });
  };

  devSimulateTrainMatch = async (req: Request, res: Response): Promise<void> => {
    const passengerId = req.passengerSession!.passengerId;
    const journeyId = req.params.id as string;
    const existing = await this.journeyService.getJourneyByIdForPassenger(passengerId, journeyId);
    const { legIndex, trainId } = req.body as { legIndex?: number; trainId: string };
    const targetLegIndex = legIndex ?? existing.currentLegIndex;

    const journey = await this.journeyService.assignTrainToActiveLeg(
      journeyId,
      targetLegIndex,
      trainId,
    );

    sendSuccess(req, res, {
      message: 'Simulated train match applied',
      data: { journey },
    });
  };

  devSimulateInterchange = async (req: Request, res: Response): Promise<void> => {
    const passengerId = req.passengerSession!.passengerId;
    const journeyId = req.params.id as string;
    const existing = await this.journeyService.getJourneyByIdForPassenger(passengerId, journeyId);
    const { legIndex } = req.body as { legIndex?: number };
    const targetLegIndex = legIndex ?? existing.currentLegIndex;

    const journey = await this.journeyService.arriveAtInterchange(journeyId, targetLegIndex);

    sendSuccess(req, res, {
      message: 'Simulated interchange arrival applied',
      data: { journey },
    });
  };
}
