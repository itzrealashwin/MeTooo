import type { AxiosInstance } from 'axios';
import { apiClient } from '../../lib/api/client';
import type { ApiSuccessResponse } from '../../types/api';

export type PassengerSessionStatus =
  | 'LOCATION_CHECK_PENDING'
  | 'LOCATION_UNVERIFIED'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'ACCESS_REVOKED'
  | 'REVOKED'
  | 'EXPIRED';

export type SessionLifecycleState =
  | 'NEW'
  | 'LOCATION_CHECK_PENDING'
  | 'LOCATION_UNVERIFIED'
  | 'ACTIVE'
  | 'ACCESS_REVOKED'
  | 'SUSPENDED'
  | 'EXPIRED';

export interface SessionVerificationMetadata {
  lineId: 'PURPLE' | 'AQUA' | null;
  stationId: string | null;
  stationName: string | null;
  lastVerifiedAt: string | null;
  graceStartedAt: string | null;
  graceExpiresAt: string | null;
}

export interface AnonymousPassengerSession {
  sessionId: string;
  displayName: string;
  status: PassengerSessionStatus;
  createdAt: string;
  expiresAt: string;
  verification?: SessionVerificationMetadata;
}

export interface HeartbeatSessionResponse extends AnonymousPassengerSession {
  lastActivityAt: string;
  serverTime: string;
}

export interface SuspensionDetails {
  sessionId?: string;
  displayName?: string;
  suspended: boolean;
  status: 'ACTIVE' | 'EXPIRED' | 'REVOKED' | 'NONE';
  banId: string | null;
  reason: string | null;
  startedAt: string | null;
  expiresAt: string | null;
  remainingMs: number;
  serverTime: string;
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

export async function restoreAnonymousSession(
  signal?: AbortSignal,
  client: AxiosInstance = apiClient,
): Promise<AnonymousPassengerSession> {
  const response = await client.get<ApiSuccessResponse<AnonymousPassengerSession>>('/sessions/me', {
    signal,
  });

  return response.data.data;
}

export async function sendSessionHeartbeat(
  signal?: AbortSignal,
  client: AxiosInstance = apiClient,
): Promise<HeartbeatSessionResponse> {
  const response = await client.post<ApiSuccessResponse<HeartbeatSessionResponse>>(
    '/sessions/me/heartbeat',
    undefined,
    { signal },
  );

  return response.data.data;
}

export async function logoutAnonymousSession(
  client: AxiosInstance = apiClient,
): Promise<{ loggedOut: boolean }> {
  const response =
    await client.post<ApiSuccessResponse<{ loggedOut: boolean }>>('/sessions/me/logout');

  return response.data.data;
}

export async function getSessionSuspensionStatus(
  signal?: AbortSignal,
  client: AxiosInstance = apiClient,
): Promise<SuspensionDetails> {
  const response = await client.get<ApiSuccessResponse<SuspensionDetails>>(
    '/sessions/me/suspension',
    { signal },
  );

  return response.data.data;
}
