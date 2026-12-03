import type { MetroLineId } from '../metro/metro.types.js';

export type JourneyStatus = 'ACTIVE' | 'IN_TRANSFER' | 'COMPLETED' | 'CANCELLED';

export type LegStatus =
  | 'PLANNED'
  | 'WAITING_TO_BOARD'
  | 'ACTIVE'
  | 'TRANSFER_PENDING'
  | 'WAITING_FOR_NEXT_TRAIN'
  | 'COMPLETED';

export interface JourneyLeg {
  legIndex: number;
  lineId: MetroLineId;
  lineName: string;
  direction: string;
  fromStationId: string;
  fromStationName: string;
  toStationId: string;
  toStationName: string;
  interchangeStationId?: string;
  interchangeStationName?: string;
  stopCount: number;
  stationIds: string[];
  status: LegStatus;
  assignedTrainId?: string;
  roomId?: string;
  matchedAt?: string;
  completedAt?: string;
}

export interface JourneyRecord {
  journeyId: string;
  passengerId: string;
  status: JourneyStatus;
  routeVersion: string;
  fromStationId: string;
  fromStationName: string;
  toStationId: string;
  toStationName: string;
  isDirect: boolean;
  transferCount: number;
  totalStops: number;
  currentLegIndex: number;
  legs: JourneyLeg[];
  activeRoomId: string | null;
  transferExpiresAt: string | null;
  outsideMetroExempt: boolean;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
  cancelledAt?: string;
}

export interface RoomMembershipChangedPayload {
  action: 'JOINED' | 'PAUSED' | 'LEFT';
  roomId: string;
  journeyId: string;
  legIndex: number;
  reason: string;
}

export interface JourneyRealtimeEmitter {
  emitJourneyUpdated(passengerId: string, journey: JourneyRecord): void;
  emitRoomMembershipChanged(passengerId: string, payload: RoomMembershipChangedPayload): void;
}
