import type { AxiosInstance } from 'axios';
import { apiClient } from '../../lib/api/client';
import type { ApiSuccessResponse } from '../../types/api';

export interface ValidateDisplayNamePayload {
  displayName: string;
  normalizedName: string;
  isValid: true;
  availabilityStatus: 'pending_room_context' | 'available' | 'taken';
}

export async function validatePassengerDisplayName(
  displayName: string,
  client: AxiosInstance = apiClient,
): Promise<ValidateDisplayNamePayload> {
  const response = await client.post<ApiSuccessResponse<ValidateDisplayNamePayload>>(
    '/passenger-entry/validate-name',
    { displayName },
  );

  return response.data.data;
}
