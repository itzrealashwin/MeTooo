import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { env } from '../../config/env';
import { ApiClientError } from '../../lib/api/client';
import type { LocationLostResponseData, VerifyLocationResponseData } from '../access/access.api';
import { SessionContext, type SessionInitStatus } from './session-context';
import {
  logoutAnonymousSession,
  restoreAnonymousSession,
  sendSessionHeartbeat,
  type AnonymousPassengerSession,
  type PassengerSessionStatus,
  type SessionLifecycleState,
  type SuspensionDetails,
} from './sessions.api';

const MAX_HEARTBEAT_RETRIES = 3;
const INITIAL_RETRY_BACKOFF_MS = 2_000;
const MAX_RETRY_BACKOFF_MS = 30_000;

function mapSessionStatusToLifecycle(status: PassengerSessionStatus): SessionLifecycleState {
  switch (status) {
    case 'LOCATION_CHECK_PENDING':
      return 'LOCATION_CHECK_PENDING';
    case 'LOCATION_UNVERIFIED':
      return 'LOCATION_UNVERIFIED';
    case 'ACTIVE':
      return 'ACTIVE';
    case 'SUSPENDED':
      return 'SUSPENDED';
    case 'ACCESS_REVOKED':
    case 'REVOKED':
      return 'ACCESS_REVOKED';
    case 'EXPIRED':
      return 'EXPIRED';
  }
}

function parseSuspensionDetailsFromError(error: unknown): SuspensionDetails | null {
  if (!(error instanceof ApiClientError)) {
    return null;
  }

  if (error.code !== 'ACCESS_SUSPENDED' && error.code !== 'SESSION_SUSPENDED') {
    return null;
  }

  const raw = error.details;
  if (!raw || typeof raw !== 'object') {
    return null;
  }

  const record = raw as Record<string, unknown>;
  const expiresAt =
    typeof record.expiresAt === 'string'
      ? record.expiresAt
      : typeof record.suspendedUntil === 'string'
        ? record.suspendedUntil
        : null;
  const startedAt =
    typeof record.startedAt === 'string'
      ? record.startedAt
      : typeof record.suspendedAt === 'string'
        ? record.suspendedAt
        : null;
  const serverTime =
    typeof record.serverTime === 'string' ? record.serverTime : new Date().toISOString();
  const remainingMs =
    typeof record.remainingMs === 'number' && Number.isFinite(record.remainingMs)
      ? Math.max(0, record.remainingMs)
      : expiresAt
        ? Math.max(0, Date.parse(expiresAt) - Date.parse(serverTime))
        : 0;

  return {
    suspended: true,
    status: 'ACTIVE',
    banId: typeof record.banId === 'string' ? record.banId : null,
    reason: typeof record.reason === 'string' ? record.reason : 'MAX_VIOLATIONS_REACHED',
    startedAt,
    expiresAt,
    remainingMs,
    serverTime,
  };
}

function mapSessionErrorToLifecycle(error: unknown): SessionLifecycleState | null {
  if (!(error instanceof ApiClientError)) {
    return null;
  }

  switch (error.code) {
    case 'SESSION_EXPIRED':
      return 'EXPIRED';
    case 'SESSION_REVOKED':
      return 'ACCESS_REVOKED';
    case 'SESSION_SUSPENDED':
    case 'ACCESS_SUSPENDED':
      return 'SUSPENDED';
    case 'SESSION_MISSING':
    case 'SESSION_INVALID':
    case 'AUTHENTICATION_REQUIRED':
      return 'NEW';
    default:
      return null;
  }
}

function isLiveHeartbeatStatus(state: SessionLifecycleState): boolean {
  return (
    state === 'LOCATION_CHECK_PENDING' || state === 'LOCATION_UNVERIFIED' || state === 'ACTIVE'
  );
}

function computeRetryDelayMs(attempt: number): number {
  const exponential = Math.min(INITIAL_RETRY_BACKOFF_MS * 2 ** attempt, MAX_RETRY_BACKOFF_MS);
  const jitter = Math.floor(Math.random() * 500);
  return exponential + jitter;
}

export interface SessionProviderProps {
  children: ReactNode;
  heartbeatIntervalMs?: number;
}

/**
 * Single source of truth for anonymous passenger session state, restoration,
 * visibility-aware heartbeats, and logout.
 * Never persists session secrets in localStorage or sessionStorage.
 */
export function SessionProvider({
  children,
  heartbeatIntervalMs = env.VITE_HEARTBEAT_INTERVAL_MS,
}: SessionProviderProps) {
  const [initStatus, setInitStatus] = useState<SessionInitStatus>('loading');
  const [lifecycleState, setLifecycleState] = useState<SessionLifecycleState>('NEW');
  const [session, setSessionState] = useState<AnonymousPassengerSession | null>(null);
  const [lastVerification, setLastVerification] = useState<VerifyLocationResponseData | null>(null);
  const [lastLocationLost, setLastLocationLost] = useState<LocationLostResponseData | null>(null);
  const [suspensionInfo, setSuspensionInfo] = useState<SuspensionDetails | null>(null);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  // Monotonic generation invalidates in-flight restore/heartbeat responses after logout or new session.
  const generationRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const heartbeatInFlightRef = useRef(false);

  const abortActiveRequests = useCallback((): void => {
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;
  }, []);

  const setSession = useCallback(
    (nextSession: AnonymousPassengerSession): void => {
      generationRef.current += 1;
      abortActiveRequests();
      heartbeatInFlightRef.current = false;
      setSessionState(nextSession);
      setLifecycleState(mapSessionStatusToLifecycle(nextSession.status));
      setLastVerification(null);
      setLastLocationLost(null);
      setSuspensionInfo(null);
      setInitStatus('ready');
    },
    [abortActiveRequests],
  );

  const applySuspensionError = useCallback(
    (error: unknown): boolean => {
      if (!(error instanceof ApiClientError)) {
        return false;
      }

      if (error.code !== 'ACCESS_SUSPENDED' && error.code !== 'SESSION_SUSPENDED') {
        return false;
      }

      generationRef.current += 1;
      abortActiveRequests();
      heartbeatInFlightRef.current = false;
      setSessionState(null);
      setSuspensionInfo(parseSuspensionDetailsFromError(error));
      setLifecycleState('SUSPENDED');
      setInitStatus('ready');
      return true;
    },
    [abortActiveRequests],
  );

  const refreshSessionStatus = useCallback(async (): Promise<void> => {
    const requestGeneration = generationRef.current;
    const controller = new AbortController();
    activeAbortRef.current = controller;

    try {
      const restored = await restoreAnonymousSession(controller.signal);
      if (controller.signal.aborted || generationRef.current !== requestGeneration) {
        return;
      }
      setSessionState(restored);
      setSuspensionInfo(null);
      setLifecycleState(mapSessionStatusToLifecycle(restored.status));
    } catch (err) {
      if (controller.signal.aborted || generationRef.current !== requestGeneration) {
        return;
      }
      const parsedSuspension = parseSuspensionDetailsFromError(err);
      if (parsedSuspension) {
        setSessionState(null);
        setSuspensionInfo(parsedSuspension);
        setLifecycleState('SUSPENDED');
        return;
      }
      const mapped = mapSessionErrorToLifecycle(err);
      setSessionState(null);
      setSuspensionInfo(null);
      setLifecycleState(mapped ?? 'NEW');
    } finally {
      if (!controller.signal.aborted && generationRef.current === requestGeneration) {
        setInitStatus('ready');
      }
    }
  }, []);

  const applyVerificationOutcome = useCallback(
    (outcome: VerifyLocationResponseData): void => {
      setLastVerification(outcome);
      if (outcome.verified) {
        setLastLocationLost(null);
      }
      const nextLifecycle = mapSessionStatusToLifecycle(outcome.sessionStatus);

      if (nextLifecycle === 'ACCESS_REVOKED' || nextLifecycle === 'EXPIRED') {
        generationRef.current += 1;
        abortActiveRequests();
        heartbeatInFlightRef.current = false;
        setSessionState(null);
        setLifecycleState(nextLifecycle);
        return;
      }

      setSessionState((prev) =>
        prev
          ? {
              ...prev,
              status: outcome.sessionStatus,
              verification: {
                lineId: outcome.lineId,
                stationId: outcome.stationId,
                stationName: outcome.stationName,
                lastVerifiedAt: outcome.lastVerifiedAt,
                graceStartedAt: outcome.graceStartedAt,
                graceExpiresAt: outcome.graceExpiresAt,
              },
            }
          : prev,
      );
      setLifecycleState(nextLifecycle);
    },
    [abortActiveRequests],
  );

  const applyLocationLostOutcome = useCallback(
    (outcome: LocationLostResponseData): void => {
      setLastLocationLost(outcome);
      const nextLifecycle = mapSessionStatusToLifecycle(outcome.sessionStatus);

      if (nextLifecycle === 'ACCESS_REVOKED' || nextLifecycle === 'EXPIRED') {
        generationRef.current += 1;
        abortActiveRequests();
        heartbeatInFlightRef.current = false;
        setSessionState(null);
        setLifecycleState(nextLifecycle);
        return;
      }

      setSessionState((prev) =>
        prev
          ? {
              ...prev,
              status: outcome.sessionStatus,
              verification: {
                lineId: prev.verification?.lineId ?? null,
                stationId: prev.verification?.stationId ?? null,
                stationName: prev.verification?.stationName ?? null,
                lastVerifiedAt: prev.verification?.lastVerifiedAt ?? null,
                graceStartedAt: outcome.graceStartedAt,
                graceExpiresAt: outcome.graceExpiresAt,
              },
            }
          : prev,
      );
      setLifecycleState(nextLifecycle);
    },
    [abortActiveRequests],
  );

  const clearSession = useCallback((): void => {
    generationRef.current += 1;
    abortActiveRequests();
    heartbeatInFlightRef.current = false;
    setSessionState(null);
    setLastVerification(null);
    setLastLocationLost(null);
    setSuspensionInfo(null);
    setLifecycleState('NEW');
  }, [abortActiveRequests]);

  const resetToNew = useCallback((): void => {
    clearSession();
    setInitStatus('ready');
  }, [clearSession]);

  const logout = useCallback(async (): Promise<void> => {
    generationRef.current += 1;
    abortActiveRequests();
    heartbeatInFlightRef.current = false;
    setIsLoggingOut(true);

    try {
      await logoutAnonymousSession();
    } catch {
      // Clear local session state even if network fails so user is logged out locally;
      // backend cookie/session remains safely governed by server expiry/revocation.
    } finally {
      setSessionState(null);
      setLifecycleState('NEW');
      setInitStatus('ready');
      setIsLoggingOut(false);
    }
  }, [abortActiveRequests]);

  // Initial session restoration on application load / refresh
  useEffect(() => {
    const requestGeneration = generationRef.current;
    const controller = new AbortController();
    activeAbortRef.current = controller;

    void (async () => {
      try {
        const restored = await restoreAnonymousSession(controller.signal);
        if (controller.signal.aborted || generationRef.current !== requestGeneration) {
          return;
        }
        setSessionState(restored);
        setLifecycleState(mapSessionStatusToLifecycle(restored.status));
      } catch (err) {
        if (controller.signal.aborted || generationRef.current !== requestGeneration) {
          return;
        }
        const parsedSuspension = parseSuspensionDetailsFromError(err);
        if (parsedSuspension) {
          setSessionState(null);
          setSuspensionInfo(parsedSuspension);
          setLifecycleState('SUSPENDED');
          return;
        }
        const mapped = mapSessionErrorToLifecycle(err);
        setSessionState(null);
        setLifecycleState(mapped ?? 'NEW');
      } finally {
        if (!controller.signal.aborted && generationRef.current === requestGeneration) {
          setInitStatus('ready');
        }
      }
    })();

    return () => {
      controller.abort();
    };
  }, []);

  // Centralized visibility-aware heartbeat loop with bounded exponential backoff + jitter
  useEffect(() => {
    if (initStatus !== 'ready' || !session || !isLiveHeartbeatStatus(lifecycleState)) {
      return;
    }

    let disposed = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let retryAttempt = 0;

    const clearScheduledTimer = (): void => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    };

    const scheduleNext = (delayMs: number): void => {
      clearScheduledTimer();
      if (disposed || document.visibilityState === 'hidden') {
        return;
      }
      timerId = setTimeout(() => {
        void executeHeartbeat();
      }, delayMs);
    };

    const executeHeartbeat = async (): Promise<void> => {
      if (disposed || heartbeatInFlightRef.current || document.visibilityState === 'hidden') {
        return;
      }

      const requestGeneration = generationRef.current;
      const controller = new AbortController();
      activeAbortRef.current = controller;
      heartbeatInFlightRef.current = true;

      try {
        const updated = await sendSessionHeartbeat(controller.signal);
        if (disposed || controller.signal.aborted || generationRef.current !== requestGeneration) {
          return;
        }

        retryAttempt = 0;
        const nextSession: AnonymousPassengerSession = {
          sessionId: updated.sessionId,
          displayName: updated.displayName,
          status: updated.status,
          createdAt: updated.createdAt,
          expiresAt: updated.expiresAt,
          verification: updated.verification,
        };
        setSessionState(nextSession);
        setLifecycleState(mapSessionStatusToLifecycle(updated.status));
        scheduleNext(heartbeatIntervalMs);
      } catch (err) {
        if (disposed || controller.signal.aborted || generationRef.current !== requestGeneration) {
          return;
        }

        const parsedSuspension = parseSuspensionDetailsFromError(err);
        if (parsedSuspension) {
          setSessionState(null);
          setSuspensionInfo(parsedSuspension);
          setLifecycleState('SUSPENDED');
          return;
        }

        const terminalLifecycle = mapSessionErrorToLifecycle(err);
        if (terminalLifecycle && terminalLifecycle !== 'NEW') {
          setSessionState(null);
          setLifecycleState(terminalLifecycle);
          return;
        }

        if (terminalLifecycle === 'NEW') {
          setSessionState(null);
          setLifecycleState('NEW');
          return;
        }

        // Temporary network or 5xx failure: preserve session and retry with bounded backoff + jitter
        if (retryAttempt < MAX_HEARTBEAT_RETRIES) {
          const delayMs = computeRetryDelayMs(retryAttempt);
          retryAttempt += 1;
          scheduleNext(delayMs);
        } else {
          retryAttempt = 0;
          scheduleNext(heartbeatIntervalMs);
        }
      } finally {
        heartbeatInFlightRef.current = false;
      }
    };

    const handleVisibilityChange = (): void => {
      if (disposed) {
        return;
      }
      if (document.visibilityState === 'hidden') {
        clearScheduledTimer();
      } else {
        void executeHeartbeat();
      }
    };

    scheduleNext(heartbeatIntervalMs);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      disposed = true;
      clearScheduledTimer();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      activeAbortRef.current?.abort();
      heartbeatInFlightRef.current = false;
    };
  }, [initStatus, session, lifecycleState, heartbeatIntervalMs]);

  return (
    <SessionContext.Provider
      value={{
        initStatus,
        lifecycleState,
        session,
        lastVerification,
        lastLocationLost,
        suspensionInfo,
        isLoggingOut,
        setSession,
        applyVerificationOutcome,
        applyLocationLostOutcome,
        applySuspensionError,
        refreshSessionStatus,
        clearSession,
        resetToNew,
        logout,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}
