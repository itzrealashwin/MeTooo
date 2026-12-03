import {
  AlertTriangle,
  Clock,
  Compass,
  Loader2,
  LogOut,
  MapPin,
  MapPinOff,
  RefreshCw,
  ShieldCheck,
  TrainFront,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { usePassengerEntry } from '../../hooks/usePassengerEntry';
import { usePassengerSession } from '../../hooks/usePassengerSession';
import { ApiClientError } from '../../lib/api/client';
import type { AnonymousPassengerSession } from '../sessions/sessions.api';
import {
  reportLocationLost,
  verifyPassengerLocation,
  type LocationLostReason,
  type VerifyLocationResponseData,
  type VerifyLocationViolationInfo,
} from './access.api';
import {
  acquireBrowserLocation,
  GeolocationAcquisitionError,
  isGeolocationSupported,
  isLocationSecureContext,
  queryGeolocationPermission,
  type BrowserPermissionState,
} from './geolocation';

type VerificationPhase = 'idle' | 'requesting_permission' | 'acquiring_gps' | 'verifying_backend';

type UiNoticeState =
  | { kind: 'none' }
  | { kind: 'permission_denied'; message: string }
  | { kind: 'insecure_context'; message: string }
  | { kind: 'unsupported'; message: string }
  | { kind: 'gps_unavailable'; message: string }
  | { kind: 'inaccurate'; message: string }
  | { kind: 'stale'; message: string }
  | { kind: 'outside_area'; message: string; violation?: VerifyLocationViolationInfo }
  | { kind: 'pending_more_checks'; message: string }
  | { kind: 'network_error'; message: string };

function mapGeoErrorToLostReason(code: GeolocationAcquisitionError['code']): LocationLostReason {
  switch (code) {
    case 'PERMISSION_DENIED':
      return 'PERMISSION_DENIED';
    case 'TIMEOUT':
      return 'TIMEOUT';
    case 'UNSUPPORTED':
    case 'INSECURE_CONTEXT':
      return 'UNSUPPORTED';
    case 'POSITION_UNAVAILABLE':
      return 'POSITION_UNAVAILABLE';
  }
}

function deriveNoticeFromSessionContext(
  lastVerification: VerifyLocationResponseData | null,
  lastLocationLost: { reasonCode: string } | null,
): UiNoticeState {
  if (lastLocationLost) {
    switch (lastLocationLost.reasonCode) {
      case 'GPS_PERMISSION_DENIED':
        return {
          kind: 'permission_denied',
          message:
            'Location permission was denied. Enable location access in your browser site settings and retry.',
        };
      case 'GPS_TIMEOUT':
        return {
          kind: 'gps_unavailable',
          message: 'Location request timed out. Please move near a window or retry.',
        };
      case 'GPS_UNAVAILABLE':
        return {
          kind: 'gps_unavailable',
          message: 'Current GPS position is unavailable right now.',
        };
      case 'GPS_STALE_LOST':
        return {
          kind: 'stale',
          message: 'Fresh GPS signal was temporarily lost. Retry when signal returns.',
        };
    }
  }

  if (lastVerification && !lastVerification.verified) {
    if (lastVerification.reasonCode === 'LOCATION_TOO_INACCURATE') {
      return {
        kind: 'inaccurate',
        message:
          'GPS accuracy is currently too coarse. Move toward a coach window or open platform and retry.',
      };
    }
    if (lastVerification.reasonCode === 'LOCATION_STALE') {
      return {
        kind: 'stale',
        message: 'The location reading was too old. Please try again for a fresh fix.',
      };
    }
    if (lastVerification.reasonCode === 'OUTSIDE_APPROVED_AREA') {
      return {
        kind: 'outside_area',
        message: 'Your location appears outside approved Pune Metro Purple and Aqua line areas.',
        violation: lastVerification.violation,
      };
    }
  }

  return { kind: 'none' };
}

export interface MetroVerificationViewProps {
  session: AnonymousPassengerSession;
  mode: 'initial' | 'reconnect';
}

export function MetroVerificationView({ session, mode }: MetroVerificationViewProps) {
  const navigate = useNavigate();
  const {
    isLoggingOut,
    logout,
    lastVerification,
    lastLocationLost,
    applyVerificationOutcome,
    applyLocationLostOutcome,
    applySuspensionError,
  } = usePassengerSession();
  const { clearEntry } = usePassengerEntry();

  const [phase, setPhase] = useState<VerificationPhase>('idle');
  const [permissionState, setPermissionState] = useState<BrowserPermissionState>('prompt');
  const [notice, setNotice] = useState<UiNoticeState>(() => {
    if (!isLocationSecureContext()) {
      return {
        kind: 'insecure_context',
        message:
          'Browser location requires HTTPS (or localhost during local development). Open Metooo over HTTPS or localhost.',
      };
    }
    if (!isGeolocationSupported()) {
      return {
        kind: 'unsupported',
        message: 'This browser does not support GPS geolocation.',
      };
    }
    return deriveNoticeFromSessionContext(lastVerification, lastLocationLost);
  });
  const [lastOutcome, setLastOutcome] = useState<VerifyLocationResponseData | null>(null);
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (!isLocationSecureContext() || !isGeolocationSupported()) {
      return;
    }

    let active = true;
    void queryGeolocationPermission().then((state) => {
      if (!active) {
        return;
      }
      setPermissionState(state);
      if (state === 'denied') {
        setNotice({
          kind: 'permission_denied',
          message:
            'Location permission is currently blocked in your browser settings. Enable location access for this site and tap Retry.',
        });
      }
    });

    return () => {
      active = false;
    };
  }, []);

  const handleEnableOrRetryLocation = async (): Promise<void> => {
    if (inFlightRef.current) {
      return;
    }

    if (!isLocationSecureContext()) {
      setNotice({
        kind: 'insecure_context',
        message:
          'Location access is blocked on insecure origins. Use HTTPS or http://localhost for local testing.',
      });
      return;
    }

    if (!isGeolocationSupported()) {
      setNotice({
        kind: 'unsupported',
        message: 'This browser does not support GPS geolocation.',
      });
      return;
    }

    inFlightRef.current = true;
    setNotice({ kind: 'none' });

    try {
      setPhase('requesting_permission');
      const currentPermission = await queryGeolocationPermission();
      setPermissionState(currentPermission);

      if (currentPermission === 'denied') {
        setNotice({
          kind: 'permission_denied',
          message:
            'Location permission was previously denied. Allow location in your browser site settings, then tap Retry.',
        });
        const lost = await reportLocationLost('PERMISSION_DENIED');
        applyLocationLostOutcome(lost);
        return;
      }

      setPhase('acquiring_gps');
      const reading = await acquireBrowserLocation();

      setPhase('verifying_backend');
      const outcome = await verifyPassengerLocation(reading);
      setLastOutcome(outcome);
      applyVerificationOutcome(outcome);

      if (!outcome.verified) {
        if (outcome.reasonCode === 'LOCATION_TOO_INACCURATE') {
          setNotice({
            kind: 'inaccurate',
            message:
              'GPS accuracy is currently too coarse. Move toward a coach window or open platform and retry.',
          });
        } else if (outcome.reasonCode === 'LOCATION_STALE') {
          setNotice({
            kind: 'stale',
            message: 'The location reading was too old. Please try again for a fresh fix.',
          });
        } else if (outcome.reasonCode === 'OUTSIDE_APPROVED_AREA') {
          setNotice({
            kind: 'outside_area',
            message:
              'Your location appears outside approved Pune Metro Purple and Aqua line areas.',
            violation: outcome.violation,
          });
        } else if (
          outcome.reasonCode === 'WITHIN_STATION_GEOFENCE' ||
          outcome.reasonCode === 'WITHIN_ROUTE_CORRIDOR'
        ) {
          setNotice({
            kind: 'pending_more_checks',
            message: `Confirmed (${outcome.consecutiveSuccessCount}/${outcome.requiredSuccessCount}). Run one more check to finish verification.`,
          });
        }
      }
    } catch (err) {
      if (err instanceof GeolocationAcquisitionError) {
        if (err.code === 'PERMISSION_DENIED') {
          setPermissionState('denied');
          setNotice({
            kind: 'permission_denied',
            message:
              'Location permission was denied. Enable location access in your browser site settings and retry.',
          });
        } else if (err.code === 'INSECURE_CONTEXT') {
          setNotice({ kind: 'insecure_context', message: err.message });
        } else if (err.code === 'UNSUPPORTED') {
          setNotice({ kind: 'unsupported', message: err.message });
        } else {
          setNotice({ kind: 'gps_unavailable', message: err.message });
        }

        try {
          const lost = await reportLocationLost(mapGeoErrorToLostReason(err.code));
          applyLocationLostOutcome(lost);
        } catch {
          // Keep local UI notice even if reporting location loss hits a transient network error.
        }
      } else if (err instanceof ApiClientError) {
        if (applySuspensionError(err)) {
          return;
        }
        if (err.code === 'SESSION_REVOKED' || err.code === 'SESSION_EXPIRED') {
          // SessionProvider / API error handling will surface terminal status on next sync.
          setNotice({ kind: 'network_error', message: err.message });
        } else if (err.statusCode === 0) {
          setNotice({
            kind: 'network_error',
            message: 'Unable to reach Metooo right now. Check your connection and retry.',
          });
        } else {
          setNotice({ kind: 'network_error', message: err.message });
        }
      } else {
        setNotice({
          kind: 'network_error',
          message: 'Unable to complete location verification right now. Please retry.',
        });
      }
    } finally {
      inFlightRef.current = false;
      setPhase('idle');
    }
  };

  const handleLogout = async (): Promise<void> => {
    clearEntry();
    await logout();
    navigate('/', { replace: true });
  };

  const isBusy = phase !== 'idle';
  const graceExpiresAt =
    session.verification?.graceExpiresAt ?? lastOutcome?.graceExpiresAt ?? null;
  const isGraceActive = mode === 'reconnect' && Boolean(graceExpiresAt);

  const buttonLabel =
    phase === 'requesting_permission'
      ? 'Requesting permission...'
      : phase === 'acquiring_gps'
        ? 'Getting GPS location...'
        : phase === 'verifying_backend'
          ? 'Verifying Metro presence...'
          : mode === 'reconnect' || notice.kind !== 'none'
            ? 'Retry location verification'
            : 'Enable Location';

  return (
    <div className="space-y-4">
      <Card className="border-violet-800/50 bg-gradient-to-br from-violet-950/60 via-slate-900 to-sky-950/40">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600/20 text-violet-300">
            {mode === 'reconnect' ? (
              <MapPinOff className="h-5 w-5" />
            ) : (
              <TrainFront className="h-5 w-5" />
            )}
          </div>
          <div>
            <h1 className="text-base font-semibold text-white">
              {mode === 'reconnect' ? 'Location check needed' : 'Anonymous session created'}
            </h1>
            <p className="mt-1 text-sm leading-relaxed text-slate-300">
              {mode === 'reconnect'
                ? 'GPS signal was temporarily lost or unverified. Re-verify your Pune Metro presence to restore access.'
                : 'To keep Metooo exclusive to Pune Metro riders, verify your current station or Purple/Aqua corridor location.'}
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-sky-400" />
              <div>
                <p className="text-sm font-medium text-slate-200">{session.displayName}</p>
                <p className="text-xs text-slate-400">
                  Session ID: <code className="text-slate-300">{session.sessionId}</code>
                </p>
              </div>
            </div>
            <Badge variant="warning">{session.status}</Badge>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3">
            <div className="flex items-start gap-2.5">
              <Compass className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />
              <div className="text-xs leading-relaxed text-slate-300">
                <p className="font-medium text-slate-100">Why Metooo needs location</p>
                <p className="mt-0.5 text-slate-400">
                  Your browser shares a one-time GPS check with our server to confirm you are inside
                  a Pune Metro station or corridor. Coordinates are never shared with other
                  passengers or stored as travel history.
                </p>
              </div>
            </div>
          </div>

          {isGraceActive && graceExpiresAt && (
            <div className="flex items-center justify-between rounded-xl border border-amber-700/70 bg-amber-950/40 px-3.5 py-3">
              <div className="flex items-center gap-2">
                <Clock className="h-4 w-4 text-amber-300" />
                <div>
                  <p className="text-xs font-medium text-amber-200">Grace period active</p>
                  <p className="text-xs text-amber-300/80">
                    Re-verify before {new Date(graceExpiresAt).toLocaleTimeString()}
                  </p>
                </div>
              </div>
              <Badge variant="warning">Grace active</Badge>
            </div>
          )}

          {notice.kind !== 'none' && (
            <div
              role="alert"
              className="rounded-lg border border-rose-900/60 bg-rose-950/40 px-3 py-2.5 text-xs text-rose-300"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <div>
                  <p>{notice.message}</p>
                  {notice.kind === 'outside_area' && notice.violation && (
                    <p className="mt-1 font-medium text-amber-200">
                      Violation recorded ({notice.violation.count} of{' '}
                      {notice.violation.maxViolations}) — {notice.violation.remainingViolations}{' '}
                      remaining before 24-hour temporary suspension.
                    </p>
                  )}
                  {(notice.kind === 'permission_denied' || permissionState === 'denied') && (
                    <p className="mt-1 text-rose-200/80">
                      Browser settings: tap the lock/site icon next to the address bar, set Location
                      to Allow, and tap Retry.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="mt-4 space-y-2.5">
          <Button
            type="button"
            variant="primary"
            disabled={isBusy || isLoggingOut}
            onClick={() => void handleEnableOrRetryLocation()}
            className="w-full"
          >
            {isBusy ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {buttonLabel}
              </>
            ) : mode === 'reconnect' || notice.kind !== 'none' ? (
              <>
                <RefreshCw className="h-4 w-4" />
                {buttonLabel}
              </>
            ) : (
              <>
                <MapPin className="h-4 w-4" />
                {buttonLabel}
              </>
            )}
          </Button>

          <Button
            type="button"
            variant="secondary"
            disabled={isLoggingOut || isBusy}
            onClick={() => void handleLogout()}
            className="w-full py-2"
          >
            <LogOut className="h-3.5 w-3.5" />
            {isLoggingOut ? 'Ending session...' : 'Log out'}
          </Button>
        </div>
      </Card>
    </div>
  );
}
