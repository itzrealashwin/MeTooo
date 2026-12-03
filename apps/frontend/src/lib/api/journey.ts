import type { ApiSuccessResponse } from '../../types/api';
import type {
  JourneyRecord,
  MetroLineId,
  MetroLineInfo,
  MetroStation,
  RoutePreviewResult,
} from '../../types/journey';
import { apiClient } from './client';

export interface OpenStationsResponse {
  routeVersion: string;
  lines: Record<MetroLineId, MetroLineInfo>;
  stations: MetroStation[];
}

export async function fetchOpenStations(params?: {
  q?: string;
  line?: MetroLineId;
}): Promise<OpenStationsResponse> {
  const response = await apiClient.get<ApiSuccessResponse<OpenStationsResponse>>(
    '/metro/stations',
    { params },
  );
  return response.data.data;
}

export async function fetchRoutePreview(
  from: string,
  to: string,
): Promise<RoutePreviewResult> {
  const response = await apiClient.get<ApiSuccessResponse<RoutePreviewResult>>(
    '/metro/routes/preview',
    { params: { from, to } },
  );
  return response.data.data;
}

export async function fetchCurrentJourney(): Promise<JourneyRecord | null> {
  const response = await apiClient.get<ApiSuccessResponse<{ journey: JourneyRecord | null }>>(
    '/journeys/current',
  );
  return response.data.data.journey;
}

export async function createJourney(options: {
  fromStationId: string;
  toStationId: string;
  idempotencyKey: string;
}): Promise<{ journey: JourneyRecord; replayed: boolean }> {
  const response = await apiClient.post<
    ApiSuccessResponse<{ journey: JourneyRecord; replayed: boolean }>
  >(
    '/journeys',
    {
      fromStationId: options.fromStationId,
      toStationId: options.toStationId,
    },
    {
      headers: {
        'Idempotency-Key': options.idempotencyKey,
      },
    },
  );
  return response.data.data;
}

export async function confirmTransfer(options: {
  journeyId: string;
  idempotencyKey: string;
}): Promise<{ journey: JourneyRecord; replayed: boolean }> {
  const response = await apiClient.post<
    ApiSuccessResponse<{ journey: JourneyRecord; replayed: boolean }>
  >(
    `/journeys/${options.journeyId}/transfer/confirm`,
    {},
    {
      headers: {
        'Idempotency-Key': options.idempotencyKey,
      },
    },
  );
  return response.data.data;
}

export async function cancelJourney(journeyId: string): Promise<JourneyRecord> {
  const response = await apiClient.post<ApiSuccessResponse<{ journey: JourneyRecord }>>(
    `/journeys/${journeyId}/cancel`,
  );
  return response.data.data.journey;
}

export async function completeJourney(journeyId: string): Promise<JourneyRecord> {
  const response = await apiClient.post<ApiSuccessResponse<{ journey: JourneyRecord }>>(
    `/journeys/${journeyId}/complete`,
  );
  return response.data.data.journey;
}

export async function devSimulateTrainMatch(
  journeyId: string,
  trainId = 'TR-101',
): Promise<JourneyRecord> {
  const response = await apiClient.post<ApiSuccessResponse<{ journey: JourneyRecord }>>(
    `/journeys/${journeyId}/dev/simulate-train-match`,
    { trainId },
  );
  return response.data.data.journey;
}

export async function devSimulateInterchange(journeyId: string): Promise<JourneyRecord> {
  const response = await apiClient.post<ApiSuccessResponse<{ journey: JourneyRecord }>>(
    `/journeys/${journeyId}/dev/simulate-interchange`,
    {},
  );
  return response.data.data.journey;
}
