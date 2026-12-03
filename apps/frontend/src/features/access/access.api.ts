import type { AxiosInstance } from 'axios';
import { apiClient } from '../../lib/api/client';
import type { ApiSuccessResponse } from '../../types/api';
import type { PassengerSessionStatus } from '../sessions/sessions.api';

export type MetroLineId = 'PURPLE' | 'AQUA';
export type VerificationType = 'STATION' | 'ROUTE_CORRIDOR' | 'NONE';

export type VerificationReasonCode =
  | 'WITHIN_STATION_GEOFENCE'
  | 'WITHIN_ROUTE_CORRIDOR'
  | 'OUTSIDE_APPROVED_AREA'
  | 'LOCATION_TOO_INACCURATE'
  | 'LOCATION_STALE'
  | 'LOCATION_UNAVAILABLE'
  | 'INVALID_COORDINATES';

export interface VerifyLocationRequest {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
}

export interface VerifyLocationViolationInfo {
  recorded: boolean;
  duplicate: boolean;
  count: number;
  maxViolations: number;
  remainingViolations: number;
  windowHours: number;
}

export interface VerifyLocationResponseData {
  verified: boolean;
  sessionStatus: PassengerSessionStatus;
  verificationType: VerificationType;
  reasonCode: VerificationReasonCode;
  stationId: string | null;
  stationName: string | null;
  lineId: MetroLineId | null;
  lastVerifiedAt: string | null;
  graceStartedAt: string | null;
  graceExpiresAt: string | null;
  requiredSuccessCount: number;
  consecutiveSuccessCount: number;
  violation?: VerifyLocationViolationInfo;
}

export type LocationLostReason =
  'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT' | 'GPS_STALE' | 'UNSUPPORTED';

export interface LocationLostResponseData {
  sessionStatus: PassengerSessionStatus;
  reasonCode: string;
  graceStartedAt: string | null;
  graceExpiresAt: string | null;
}

export async function verifyPassengerLocation(
  payload: VerifyLocationRequest,
  signal?: AbortSignal,
  client: AxiosInstance = apiClient,
): Promise<VerifyLocationResponseData> {
  const response = await client.post<ApiSuccessResponse<VerifyLocationResponseData>>(
    '/access/verify-location',
    payload,
    { signal },
  );

  return response.data.data;
}

export async function reportLocationLost(
  reason: LocationLostReason,
  signal?: AbortSignal,
  client: AxiosInstance = apiClient,
): Promise<LocationLostResponseData> {
  const response = await client.post<ApiSuccessResponse<LocationLostResponseData>>(
    '/access/location-lost',
    { reason },
    { signal },
  );

  return response.data.data;
}
