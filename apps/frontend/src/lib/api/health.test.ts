import type { AxiosInstance } from 'axios';
import { AxiosError, AxiosHeaders } from 'axios';
import { describe, expect, it, vi } from 'vitest';
import { ApiClientError, normalizeApiError } from './client';
import { fetchLivenessHealth, fetchReadinessHealth } from './health';

describe('API client and health integration', () => {
  it('fetches liveness health payload cleanly', async () => {
    const mockClient = {
      get: vi.fn().mockResolvedValue({
        data: {
          success: true,
          message: 'Backend process is alive',
          data: {
            status: 'ok',
            service: 'metooo-backend',
            uptimeSeconds: 12,
            timestamp: '2026-01-01T00:00:00.000Z',
          },
          meta: {
            requestId: 'req-1',
            timestamp: '2026-01-01T00:00:00.000Z',
          },
        },
      }),
    } as unknown as AxiosInstance;

    const result = await fetchLivenessHealth(mockClient);

    expect(mockClient.get).toHaveBeenCalledWith('/health/live');
    expect(result.data.status).toBe('ok');
    expect(result.data.service).toBe('metooo-backend');
  });

  it('returns backendReachable=true and databaseReady=false when /health/ready returns 503 ApiClientError', async () => {
    const mockClient = {
      get: vi.fn().mockRejectedValue(
        new ApiClientError({
          message: 'Backend dependencies are not ready',
          statusCode: 503,
          code: 'SERVICE_UNAVAILABLE',
          requestId: 'req-503',
        }),
      ),
    } as unknown as AxiosInstance;

    const result = await fetchReadinessHealth(mockClient);

    expect(result.backendReachable).toBe(true);
    expect(result.databaseReady).toBe(false);
    expect(result.requestId).toBe('req-503');
  });

  it('normalizes Axios HTTP and network errors into ApiClientError', () => {
    const headers = new AxiosHeaders();
    const httpErr = new AxiosError(
      'Service Unavailable',
      'ERR_BAD_RESPONSE',
      undefined,
      undefined,
      {
        status: 503,
        statusText: 'Service Unavailable',
        headers,
        config: { headers },
        data: {
          success: false,
          error: {
            code: 'SERVICE_UNAVAILABLE',
            message: 'Database offline',
          },
          meta: {
            requestId: 'req-99',
          },
        },
      },
    );

    const normalizedHttp = normalizeApiError(httpErr);
    expect(normalizedHttp).toBeInstanceOf(ApiClientError);
    expect(normalizedHttp.statusCode).toBe(503);
    expect(normalizedHttp.code).toBe('SERVICE_UNAVAILABLE');
    expect(normalizedHttp.message).toBe('Database offline');

    const networkErr = new AxiosError('Network Error', 'ERR_NETWORK');
    const normalizedNetwork = normalizeApiError(networkErr);
    expect(normalizedNetwork.statusCode).toBe(0);
    expect(normalizedNetwork.code).toBe('NETWORK_ERROR');
  });
});
