export type MetroLineId = 'PURPLE' | 'AQUA' | 'PINK';

export type OperationalStatus = 'OPEN' | 'CLOSED' | 'UNDER_CONSTRUCTION';

export interface StationCoordinates {
  lat: number;
  lng: number;
}

export interface MetroInterchange {
  stationId: string;
  lines: MetroLineId[];
}

export interface MetroStation {
  stationId: string;
  name: string;
  lines: MetroLineId[];
  sequenceByLine: Partial<Record<MetroLineId, number>>;
  coordinates: StationCoordinates;
  geofenceRadiusMeters: number;
  operationalStatus: OperationalStatus;
  interchanges: MetroInterchange[];
}

export interface MetroLineInfo {
  lineId: MetroLineId;
  name: string;
  colorHex: string;
}

export interface MetroNetworkDataset {
  routeVersion: string;
  lines: Record<MetroLineId, MetroLineInfo>;
  stations: MetroStation[];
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
