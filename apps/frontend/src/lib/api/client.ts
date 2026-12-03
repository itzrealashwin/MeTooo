import axios, { AxiosError, type AxiosInstance } from 'axios';
import { env } from '../../config/env';
import type { ApiErrorResponse } from '../../types/api';
import { getPassengerSession } from '../session/passengerSession';

export class ApiClientError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly requestId?: string;
  public readonly details?: unknown;

  constructor(options: {
    message: string;
    statusCode: number;
    code: string;
    requestId?: string;
    details?: unknown;
  }) {
    super(options.message);
    this.name = 'ApiClientError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.requestId = options.requestId;
    this.details = options.details;
  }
}

export function normalizeApiError(error: unknown): ApiClientError {
  if (error instanceof ApiClientError) {
    return error;
  }

  if (axios.isAxiosError(error)) {
    const axiosError = error as AxiosError<ApiErrorResponse>;
    const response = axiosError.response;

    if (response) {
      const apiError = response.data?.error;
      return new ApiClientError({
        message: apiError?.message ?? `Request failed with status ${response.status}`,
        statusCode: response.status,
        code: apiError?.code ?? 'HTTP_ERROR',
        requestId: response.data?.meta?.requestId,
        details: apiError?.details,
      });
    }

    if (axiosError.code === 'ECONNABORTED') {
      return new ApiClientError({
        message: 'Backend request timed out',
        statusCode: 0,
        code: 'REQUEST_TIMEOUT',
      });
    }

    return new ApiClientError({
      message: 'Unable to reach Metooo backend service',
      statusCode: 0,
      code: 'NETWORK_ERROR',
    });
  }

  return new ApiClientError({
    message: error instanceof Error ? error.message : 'Unexpected client error',
    statusCode: 0,
    code: 'UNKNOWN_ERROR',
  });
}

export function createApiClient(baseURL: string = env.VITE_API_BASE_URL): AxiosInstance {
  const client = axios.create({
    baseURL,
    timeout: 8_000,
    withCredentials: true,
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
  });

  client.interceptors.request.use((config) => {
    const session = getPassengerSession();
    config.headers.set('x-passenger-id', session.passengerId);
    config.headers.set('x-metro-verified', String(session.isMetroVerified));
    return config;
  });

  client.interceptors.response.use(
    (response) => response,
    (error: unknown) => Promise.reject(normalizeApiError(error)),
  );

  return client;
}

export const apiClient = createApiClient();
