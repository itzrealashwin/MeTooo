export type MetroLineId = 'PURPLE' | 'AQUA' | 'PINK';

export type OperationalStatus = 'OPEN' | 'CLOSED' | 'UNDER_CONSTRUCTION';

export interface MetroLineInfo {
  lineId: MetroLineId;
  name: string;
  colorHex: string;
}

export interface MetroStation {
  stationId: string;
  name: string;
  lines: MetroLineId[];
  sequenceByLine: Partial<Record<MetroLineId, number>>;
  coordinates: {
    lat: number;
    lng: number;
  };
  geofenceRadiusMeters: number;
  operationalStatus: OperationalStatus;
}

export interface RouteLegPreview {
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
}

export interface RoutePreviewResult {
  routeVersion: string;
  fromStation: MetroStation;
  toStation: MetroStation;
  isDirect: boolean;
  transferCount: number;
  totalStops: number;
  interchangeStations: Array<{ stationId: string; name: string }>;
  legs: RouteLegPreview[];
}

export type JourneyStatus = 'ACTIVE' | 'IN_TRANSFER' | 'COMPLETED' | 'CANCELLED';

export type LegStatus =
  | 'PLANNED'
  | 'WAITING_TO_BOARD'
  | 'ACTIVE'
  | 'TRANSFER_PENDING'
  | 'WAITING_FOR_NEXT_TRAIN'
  | 'COMPLETED';

export interface JourneyLeg extends RouteLegPreview {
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
