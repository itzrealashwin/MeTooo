import { randomUUID } from 'node:crypto';
import { AppError } from '../../shared/errors/app-error.js';
import type { MetroService } from '../metro/metro.service.js';
import {
  InMemoryJourneyRepository,
  type JourneyRepository,
} from './journey.repository.js';
import type {
  JourneyLeg,
  JourneyRealtimeEmitter,
  JourneyRecord,
} from './journey.types.js';

export interface JourneyServiceOptions {
  metroService: MetroService;
  repository?: JourneyRepository;
  transferTimeoutMinutes?: number;
  realtimeEmitter?: JourneyRealtimeEmitter;
}

export class JourneyService {
  private readonly metroService: MetroService;
  private readonly repository: JourneyRepository;
  private readonly transferTimeoutMinutes: number;
  private realtimeEmitter?: JourneyRealtimeEmitter;

  constructor(options: JourneyServiceOptions) {
    this.metroService = options.metroService;
    this.repository = options.repository ?? new InMemoryJourneyRepository();
    this.transferTimeoutMinutes = options.transferTimeoutMinutes ?? 15;
    this.realtimeEmitter = options.realtimeEmitter;
  }

  setRealtimeEmitter(emitter: JourneyRealtimeEmitter): void {
    this.realtimeEmitter = emitter;
  }

  async createJourney(options: {
    passengerId: string;
    fromStationId: string;
    toStationId: string;
    idempotencyKey?: string;
  }): Promise<{ journey: JourneyRecord; replayed: boolean }> {
    const { passengerId, fromStationId, toStationId, idempotencyKey } = options;

    if (idempotencyKey) {
      const compositeKey = `create_journey:${passengerId}:${idempotencyKey}`;
      const existing = await this.repository.getIdempotencyRecord(compositeKey);
      if (existing) {
        return { journey: existing.responseBody, replayed: true };
      }
    }

    const activeJourney = await this.repository.findActiveByPassengerId(passengerId);
    if (activeJourney) {
      throw AppError.conflict(
        'Passenger already has an active or in-transfer journey',
        'ACTIVE_JOURNEY_EXISTS',
        { activeJourneyId: activeJourney.journeyId },
      );
    }

    const preview = await this.metroService.previewRoute(fromStationId, toStationId);
    const nowIso = new Date().toISOString();

    const legs: JourneyLeg[] = preview.legs.map((leg, index) => ({
      legIndex: leg.legIndex,
      lineId: leg.lineId,
      lineName: leg.lineName,
      direction: leg.direction,
      fromStationId: leg.fromStationId,
      fromStationName: leg.fromStationName,
      toStationId: leg.toStationId,
      toStationName: leg.toStationName,
      ...(leg.interchangeStationId ? { interchangeStationId: leg.interchangeStationId } : {}),
      ...(leg.interchangeStationName
        ? { interchangeStationName: leg.interchangeStationName }
        : {}),
      stopCount: leg.stopCount,
      stationIds: leg.stationIds,
      status: index === 0 ? 'WAITING_TO_BOARD' : 'PLANNED',
    }));

    const journey: JourneyRecord = {
      journeyId: `jrn_${randomUUID()}`,
      passengerId,
      status: 'ACTIVE',
      routeVersion: preview.routeVersion,
      fromStationId: preview.fromStation.stationId,
      fromStationName: preview.fromStation.name,
      toStationId: preview.toStation.stationId,
      toStationName: preview.toStation.name,
      isDirect: preview.isDirect,
      transferCount: preview.transferCount,
      totalStops: preview.totalStops,
      currentLegIndex: 0,
      legs,
      activeRoomId: null,
      transferExpiresAt: null,
      outsideMetroExempt: false,
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    const created = await this.repository.create(journey);

    if (idempotencyKey) {
      await this.repository.saveIdempotencyRecord({
        compositeKey: `create_journey:${passengerId}:${idempotencyKey}`,
        passengerId,
        operation: 'CREATE_JOURNEY',
        statusCode: 201,
        responseBody: created,
      });
    }

    this.realtimeEmitter?.emitJourneyUpdated(passengerId, created);
    return { journey: created, replayed: false };
  }

  async getCurrentJourney(passengerId: string): Promise<JourneyRecord | null> {
    return this.repository.findActiveByPassengerId(passengerId);
  }

  async getJourneyByIdForPassenger(
    passengerId: string,
    journeyId: string,
  ): Promise<JourneyRecord> {
    const journey = await this.repository.findById(journeyId);
    if (!journey) {
      throw AppError.notFound('Journey not found', 'JOURNEY_NOT_FOUND');
    }
    if (journey.passengerId !== passengerId) {
      throw AppError.forbidden('You do not have access to this journey', 'FORBIDDEN');
    }
    return journey;
  }

  /**
   * Module 3 Integration Hook:
   * Called when GPS + time matching assigns a physical train to the passenger's waiting leg.
   */
  async assignTrainToActiveLeg(
    journeyId: string,
    legIndex: number,
    trainId: string,
    roomId?: string,
  ): Promise<JourneyRecord> {
    const journey = await this.repository.findById(journeyId);
    if (!journey) {
      throw AppError.notFound('Journey not found', 'JOURNEY_NOT_FOUND');
    }

    if (journey.status === 'COMPLETED' || journey.status === 'CANCELLED') {
      throw AppError.conflict(
        `Cannot assign train to a ${journey.status} journey`,
        'JOURNEY_ALREADY_TERMINAL',
      );
    }

    const leg = journey.legs[legIndex];
    if (!leg) {
      throw AppError.notFound(`Leg ${legIndex} not found on journey`, 'LEG_NOT_FOUND');
    }

    if (legIndex !== journey.currentLegIndex) {
      throw AppError.conflict(
        `Leg ${legIndex} is not the current leg (${journey.currentLegIndex})`,
        'INVALID_LEG_TRANSITION',
      );
    }

    if (leg.status === 'TRANSFER_PENDING') {
      throw AppError.conflict(
        'Passenger must confirm transfer before boarding the next train',
        'TRANSFER_CONFIRMATION_REQUIRED',
      );
    }

    if (
      journey.status === 'IN_TRANSFER' &&
      journey.transferExpiresAt &&
      new Date(journey.transferExpiresAt).getTime() <= Date.now()
    ) {
      throw AppError.conflict(
        'Transfer window has expired; please cancel or start a new journey',
        'TRANSFER_WINDOW_EXPIRED',
      );
    }

    if (leg.status !== 'WAITING_TO_BOARD' && leg.status !== 'WAITING_FOR_NEXT_TRAIN') {
      throw AppError.conflict(
        `Leg ${legIndex} cannot transition from ${leg.status} to ACTIVE`,
        'INVALID_LEG_TRANSITION',
      );
    }

    const nowIso = new Date().toISOString();
    const resolvedRoomId = roomId ?? `train:${leg.lineId}:${trainId}`;

    leg.status = 'ACTIVE';
    leg.assignedTrainId = trainId;
    leg.roomId = resolvedRoomId;
    leg.matchedAt = nowIso;

    journey.status = 'ACTIVE';
    journey.activeRoomId = resolvedRoomId;
    journey.transferExpiresAt = null;
    journey.outsideMetroExempt = false;
    journey.updatedAt = nowIso;

    const saved = await this.repository.save(journey);

    this.realtimeEmitter?.emitRoomMembershipChanged(journey.passengerId, {
      action: 'JOINED',
      roomId: resolvedRoomId,
      journeyId: saved.journeyId,
      legIndex,
      reason: `Matched to ${leg.lineName} train ${trainId}`,
    });
    this.realtimeEmitter?.emitJourneyUpdated(journey.passengerId, saved);

    return saved;
  }

  /**
   * Module 3 Integration Hook:
   * Called when the passenger arrives at an interchange station on an active multi-leg journey.
   */
  async arriveAtInterchange(journeyId: string, legIndex: number): Promise<JourneyRecord> {
    const journey = await this.repository.findById(journeyId);
    if (!journey) {
      throw AppError.notFound('Journey not found', 'JOURNEY_NOT_FOUND');
    }

    if (journey.status !== 'ACTIVE') {
      throw AppError.conflict(
        `Cannot trigger interchange arrival while journey is ${journey.status}`,
        'INVALID_INTERCHANGE_TRANSITION',
      );
    }

    if (legIndex !== journey.currentLegIndex) {
      throw AppError.conflict(
        `Leg ${legIndex} is not the current active leg`,
        'INVALID_INTERCHANGE_TRANSITION',
      );
    }

    const currentLeg = journey.legs[legIndex];
    const nextLeg = journey.legs[legIndex + 1];

    if (!currentLeg || !nextLeg) {
      throw AppError.conflict(
        'Interchange arrival requires a subsequent leg',
        'NO_NEXT_LEG_FOR_INTERCHANGE',
      );
    }

    if (currentLeg.status !== 'ACTIVE') {
      throw AppError.conflict(
        `Current leg must be ACTIVE to arrive at interchange (got ${currentLeg.status})`,
        'INVALID_INTERCHANGE_TRANSITION',
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const previousRoomId = currentLeg.roomId ?? journey.activeRoomId;

    currentLeg.status = 'COMPLETED';
    currentLeg.completedAt = nowIso;

    nextLeg.status = 'TRANSFER_PENDING';

    journey.status = 'IN_TRANSFER';
    journey.currentLegIndex = legIndex + 1;
    journey.activeRoomId = null;
    journey.transferExpiresAt = new Date(
      now.getTime() + this.transferTimeoutMinutes * 60_000,
    ).toISOString();
    journey.outsideMetroExempt = true;
    journey.updatedAt = nowIso;

    const saved = await this.repository.save(journey);

    if (previousRoomId) {
      this.realtimeEmitter?.emitRoomMembershipChanged(journey.passengerId, {
        action: 'PAUSED',
        roomId: previousRoomId,
        journeyId: saved.journeyId,
        legIndex,
        reason: `Arrived at interchange ${currentLeg.toStationName}; previous train chat paused`,
      });
    }
    this.realtimeEmitter?.emitJourneyUpdated(journey.passengerId, saved);

    return saved;
  }

  async confirmTransfer(options: {
    passengerId: string;
    journeyId: string;
    idempotencyKey?: string;
  }): Promise<{ journey: JourneyRecord; replayed: boolean }> {
    const { passengerId, journeyId, idempotencyKey } = options;

    if (idempotencyKey) {
      const compositeKey = `confirm_transfer:${passengerId}:${journeyId}:${idempotencyKey}`;
      const existing = await this.repository.getIdempotencyRecord(compositeKey);
      if (existing) {
        return { journey: existing.responseBody, replayed: true };
      }
    }

    const journey = await this.getJourneyByIdForPassenger(passengerId, journeyId);

    if (journey.status !== 'IN_TRANSFER') {
      throw AppError.conflict(
        `Transfer confirmation is only valid when journey is IN_TRANSFER (got ${journey.status})`,
        'INVALID_TRANSFER_CONFIRMATION',
      );
    }

    if (
      journey.transferExpiresAt &&
      new Date(journey.transferExpiresAt).getTime() <= Date.now()
    ) {
      throw AppError.conflict(
        'Transfer window has expired; please cancel or start a new journey',
        'TRANSFER_WINDOW_EXPIRED',
      );
    }

    const currentLeg = journey.legs[journey.currentLegIndex];
    if (!currentLeg || currentLeg.status !== 'TRANSFER_PENDING') {
      throw AppError.conflict(
        `Current leg is not awaiting transfer confirmation (got ${currentLeg?.status ?? 'NONE'})`,
        'INVALID_TRANSFER_CONFIRMATION',
      );
    }

    currentLeg.status = 'WAITING_FOR_NEXT_TRAIN';
    journey.updatedAt = new Date().toISOString();

    const saved = await this.repository.save(journey);

    if (idempotencyKey) {
      await this.repository.saveIdempotencyRecord({
        compositeKey: `confirm_transfer:${passengerId}:${journeyId}:${idempotencyKey}`,
        passengerId,
        operation: 'CONFIRM_TRANSFER',
        statusCode: 200,
        responseBody: saved,
      });
    }

    this.realtimeEmitter?.emitJourneyUpdated(passengerId, saved);
    return { journey: saved, replayed: false };
  }

  async cancelJourney(passengerId: string, journeyId: string): Promise<JourneyRecord> {
    const journey = await this.getJourneyByIdForPassenger(passengerId, journeyId);

    if (journey.status === 'COMPLETED' || journey.status === 'CANCELLED') {
      throw AppError.conflict(
        `Journey is already ${journey.status}`,
        'JOURNEY_ALREADY_TERMINAL',
      );
    }

    const nowIso = new Date().toISOString();
    const previousRoomId = journey.activeRoomId;
    const currentLegIndex = journey.currentLegIndex;

    journey.status = 'CANCELLED';
    journey.cancelledAt = nowIso;
    journey.activeRoomId = null;
    journey.transferExpiresAt = null;
    journey.outsideMetroExempt = false;
    journey.updatedAt = nowIso;

    const saved = await this.repository.save(journey);

    if (previousRoomId) {
      this.realtimeEmitter?.emitRoomMembershipChanged(passengerId, {
        action: 'LEFT',
        roomId: previousRoomId,
        journeyId: saved.journeyId,
        legIndex: currentLegIndex,
        reason: 'Journey cancelled by passenger',
      });
    }
    this.realtimeEmitter?.emitJourneyUpdated(passengerId, saved);

    return saved;
  }

  async completeJourney(passengerId: string, journeyId: string): Promise<JourneyRecord> {
    const journey = await this.getJourneyByIdForPassenger(passengerId, journeyId);

    if (journey.status !== 'ACTIVE') {
      throw AppError.conflict(
        `Only an ACTIVE journey can be completed (got ${journey.status})`,
        'INVALID_JOURNEY_COMPLETION',
      );
    }

    const isFinalLeg = journey.currentLegIndex === journey.legs.length - 1;
    const currentLeg = journey.legs[journey.currentLegIndex];

    if (!isFinalLeg || !currentLeg || currentLeg.status !== 'ACTIVE') {
      throw AppError.conflict(
        'Journey can only be completed when the final leg is ACTIVE',
        'INVALID_JOURNEY_COMPLETION',
      );
    }

    const nowIso = new Date().toISOString();
    const previousRoomId = currentLeg.roomId ?? journey.activeRoomId;

    currentLeg.status = 'COMPLETED';
    currentLeg.completedAt = nowIso;

    journey.status = 'COMPLETED';
    journey.completedAt = nowIso;
    journey.activeRoomId = null;
    journey.transferExpiresAt = null;
    journey.outsideMetroExempt = false;
    journey.updatedAt = nowIso;

    const saved = await this.repository.save(journey);

    if (previousRoomId) {
      this.realtimeEmitter?.emitRoomMembershipChanged(passengerId, {
        action: 'LEFT',
        roomId: previousRoomId,
        journeyId: saved.journeyId,
        legIndex: journey.currentLegIndex,
        reason: 'Arrived at destination station; journey completed',
      });
    }
    this.realtimeEmitter?.emitJourneyUpdated(passengerId, saved);

    return saved;
  }

  async isPassengerAuthorizedForRoom(passengerId: string, roomId: string): Promise<boolean> {
    const journey = await this.repository.findActiveByPassengerId(passengerId);
    if (!journey) {
      return false;
    }

    if (journey.status !== 'ACTIVE' || journey.activeRoomId !== roomId) {
      return false;
    }

    const currentLeg = journey.legs[journey.currentLegIndex];
    return Boolean(currentLeg && currentLeg.status === 'ACTIVE' && currentLeg.roomId === roomId);
  }
}
