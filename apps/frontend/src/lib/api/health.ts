import type { AxiosInstance } from 'axios';
import type { ApiSuccessResponse, LivenessPayload, ReadinessPayload } from '../../types/api';
import { apiClient, ApiClientError } from './client';

export async function fetchLivenessHealth(
  client: AxiosInstance = apiClient,
): Promise<ApiSuccessResponse<LivenessPayload>> {
  const response = await client.get<ApiSuccessResponse<LivenessPayload>>('/health/live');
  return response.data;
}

export interface ReadinessCheckResult {
  backendReachable: boolean;
  databaseReady: boolean;
  latencyMs?: number;
  statusMessage: string;
  requestId?: string;
}

export async function fetchReadinessHealth(
  client: AxiosInstance = apiClient,
): Promise<ReadinessCheckResult> {
  try {
    const response = await client.get<ApiSuccessResponse<ReadinessPayload>>('/health/ready');
    const payload = response.data;

    return {
      backendReachable: true,
      databaseReady: payload.data.ready,
      latencyMs: payload.data.checks.database.latencyMs,
      statusMessage: payload.message,
      requestId: payload.meta.requestId,
    };
  } catch (err) {
    if (err instanceof ApiClientError && err.statusCode === 503) {
      return {
        backendReachable: true,
        databaseReady: false,
        statusMessage: err.message,
        requestId: err.requestId,
      };
    }

    throw err;
  }
}
