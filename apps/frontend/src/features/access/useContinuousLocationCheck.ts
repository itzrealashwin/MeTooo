import { useEffect, useRef } from 'react';
import { env } from '../../config/env';
import { usePassengerSession } from '../../hooks/usePassengerSession';
import { reportLocationLost, verifyPassengerLocation } from './access.api';
import {
  acquireBrowserLocation,
  GeolocationAcquisitionError,
  isGeolocationSupported,
  isLocationSecureContext,
} from './geolocation';

export interface ContinuousLocationOptions {
  enabled: boolean;
  checkIntervalMs?: number;
  staleAfterMs?: number;
}

/**
 * Periodically re-verifies Metro presence while a passenger session is `ACTIVE`.
 * - Pauses when the tab is hidden and re-verifies immediately on resume.
 * - Prevents overlapping GPS/API requests.
 * - Marks session `LOCATION_UNVERIFIED` via server when no fresh usable fix is
 *   obtained within `staleAfterMs` (default 60s), without counting tunnel GPS loss
 *   as an outside-Metro violation.
 */
export function useContinuousLocationCheck({
  enabled,
  checkIntervalMs = env.VITE_LOCATION_CHECK_INTERVAL_MS,
  staleAfterMs = env.VITE_LOCATION_STALE_AFTER_MS,
}: ContinuousLocationOptions): void {
  const { session, applyVerificationOutcome, applyLocationLostOutcome, applySuspensionError } =
    usePassengerSession();

  const inFlightRef = useRef(false);
  const lastUsableFixAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (session?.verification?.lastVerifiedAt) {
      const parsed = Date.parse(session.verification.lastVerifiedAt);
      if (Number.isFinite(parsed)) {
        lastUsableFixAtRef.current = parsed;
      }
    } else if (lastUsableFixAtRef.current === null) {
      lastUsableFixAtRef.current = Date.now();
    }
  }, [session?.verification?.lastVerifiedAt]);

  useEffect(() => {
    if (!enabled || !session || session.status !== 'ACTIVE') {
      return;
    }

    if (!isLocationSecureContext() || !isGeolocationSupported()) {
      return;
    }

    let disposed = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const abortController = new AbortController();

    const clearTimer = (): void => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
    };

    const scheduleNext = (): void => {
      clearTimer();
      if (disposed || document.visibilityState === 'hidden') {
        return;
      }
      timerId = setTimeout(() => {
        void runCheck();
      }, checkIntervalMs);
    };

    const handleStaleOrUnavailable = async (
      reason: 'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT' | 'GPS_STALE',
    ): Promise<void> => {
      const lastFixAt = lastUsableFixAtRef.current ?? Date.now();
      const elapsedSinceFix = Date.now() - lastFixAt;
      if (elapsedSinceFix >= staleAfterMs || reason === 'PERMISSION_DENIED') {
        try {
          const lost = await reportLocationLost(
            reason === 'PERMISSION_DENIED' ? 'PERMISSION_DENIED' : 'GPS_STALE',
            abortController.signal,
          );
          if (!disposed) {
            applyLocationLostOutcome(lost);
          }
          return;
        } catch {
          // Ignore transient network interruption during tunnel travel.
        }
      }
      scheduleNext();
    };

    const runCheck = async (): Promise<void> => {
      if (disposed || inFlightRef.current || document.visibilityState === 'hidden') {
        return;
      }

      inFlightRef.current = true;
      try {
        const reading = await acquireBrowserLocation();
        if (disposed) {
          return;
        }

        const outcome = await verifyPassengerLocation(reading, abortController.signal);
        if (disposed) {
          return;
        }

        if (outcome.verified) {
          lastUsableFixAtRef.current = Date.now();
          applyVerificationOutcome(outcome);
          scheduleNext();
          return;
        }

        if (outcome.sessionStatus === 'ACCESS_REVOKED') {
          applyVerificationOutcome(outcome);
          return;
        }

        if (
          outcome.reasonCode === 'LOCATION_TOO_INACCURATE' ||
          outcome.reasonCode === 'LOCATION_STALE'
        ) {
          await handleStaleOrUnavailable('GPS_STALE');
          return;
        }

        applyVerificationOutcome(outcome);
      } catch (err) {
        if (disposed || abortController.signal.aborted) {
          return;
        }

        if (applySuspensionError(err)) {
          return;
        }

        if (err instanceof GeolocationAcquisitionError) {
          await handleStaleOrUnavailable(
            err.code === 'PERMISSION_DENIED'
              ? 'PERMISSION_DENIED'
              : err.code === 'TIMEOUT'
                ? 'TIMEOUT'
                : 'POSITION_UNAVAILABLE',
          );
          return;
        }

        // Transient network outage should not break the active ride; try next interval.
        scheduleNext();
      } finally {
        inFlightRef.current = false;
      }
    };

    const handleVisibilityChange = (): void => {
      if (disposed) {
        return;
      }
      if (document.visibilityState === 'hidden') {
        clearTimer();
      } else {
        void runCheck();
      }
    };

    scheduleNext();
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      disposed = true;
      clearTimer();
      abortController.abort();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      inFlightRef.current = false;
    };
  }, [
    enabled,
    session,
    checkIntervalMs,
    staleAfterMs,
    applyVerificationOutcome,
    applyLocationLostOutcome,
    applySuspensionError,
  ]);
}
