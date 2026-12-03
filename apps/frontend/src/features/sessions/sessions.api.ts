import type { AxiosInstance } from 'axios';
import { apiClient } from '../../lib/api/client';
import type { ApiSuccessResponse } from '../../types/api';

export type PassengerSessionStatus = 'LOCATION_CHECK_PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED';

export interface AnonymousPassengerSession {
  sessionId: string;
  displayName: string;
  status: PassengerSessionStatus;
  createdAt: string;
  expiresAt: string;
}

export async function createAnonymousSession(
  displayName: string,
  idempotencyKey: string,
  client: AxiosInstance = apiClient,
): Promise<AnonymousPassengerSession> {
  const response = await client.post<ApiSuccessResponse<AnonymousPassengerSession>>(
    '/sessions',
    { displayName },
    {
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
    },
  );

  return response.data.data;
}
