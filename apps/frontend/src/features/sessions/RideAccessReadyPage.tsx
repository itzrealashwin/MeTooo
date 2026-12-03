import { CheckCircle2, Clock, LogOut, MapPin, TrainFront } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { usePassengerEntry } from '../../hooks/usePassengerEntry';
import { usePassengerSession } from '../../hooks/usePassengerSession';
import { useContinuousLocationCheck } from '../access/useContinuousLocationCheck';

export interface RideAccessReadyPageProps {
  locationCheckIntervalMs?: number;
  locationStaleAfterMs?: number;
}

/**
 * Protected route shell accessible only when the backend confirms `status === 'ACTIVE'`.
 */
export function RideAccessReadyPage({
  locationCheckIntervalMs,
  locationStaleAfterMs,
}: RideAccessReadyPageProps) {
  const navigate = useNavigate();
  const { session, lastVerification, isLoggingOut, logout } = usePassengerSession();
  const { clearEntry } = usePassengerEntry();

  useContinuousLocationCheck({
    enabled: Boolean(session && session.status === 'ACTIVE'),
    checkIntervalMs: locationCheckIntervalMs,
    staleAfterMs: locationStaleAfterMs,
  });

  const handleLogout = async (): Promise<void> => {
    clearEntry();
    await logout();
    navigate('/', { replace: true });
  };

  const lineId = lastVerification?.lineId ?? session?.verification?.lineId ?? null;
  const stationName = lastVerification?.stationName ?? session?.verification?.stationName ?? null;
  const verificationType = lastVerification?.verificationType ?? null;
  const lastVerifiedAt =
    lastVerification?.lastVerifiedAt ?? session?.verification?.lastVerifiedAt ?? null;

  return (
    <div className="space-y-4">
      <Card className="border-violet-800/50 bg-gradient-to-br from-violet-950/60 via-slate-900 to-sky-950/40">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600/20 text-violet-300">
            <TrainFront className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white">Metro access authorized</h1>
            <p className="mt-1 text-sm leading-relaxed text-slate-300">
              {verificationType === 'ROUTE_CORRIDOR'
                ? 'Route corridor verified on Pune Metro.'
                : stationName
                  ? `Metro station verified at ${stationName}.`
                  : 'Your anonymous passenger session is active and verified for Pune Metro features.'}
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-300" />
              <div>
                <p className="text-sm font-medium text-slate-200">
                  {session?.displayName ?? 'Passenger'}
                </p>
                <p className="text-xs text-slate-400">
                  Session ID: <code className="text-slate-300">{session?.sessionId}</code>
                </p>
              </div>
            </div>
            <Badge variant="success">ACTIVE</Badge>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              <MapPin className="h-4 w-4 text-sky-400" />
              <div>
                <p className="text-sm font-medium text-slate-200">
                  {stationName ?? (lineId ? `${lineId} Line Corridor` : 'Pune Metro Area')}
                </p>
                <p className="text-xs text-slate-400">
                  {verificationType === 'ROUTE_CORRIDOR'
                    ? 'Route corridor verified'
                    : stationName
                      ? 'Metro station verified'
                      : 'Presence verified'}
                </p>
              </div>
            </div>
            {lineId && <Badge variant="neutral">{lineId} LINE</Badge>}
          </div>

          {lastVerifiedAt && (
            <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3">
              <div className="flex items-center gap-2.5">
                <Clock className="h-4 w-4 text-slate-400" />
                <div>
                  <p className="text-sm font-medium text-slate-200">Last verified</p>
                  <p className="text-xs text-slate-400">
                    {new Date(lastVerifiedAt).toLocaleTimeString()}
                  </p>
                </div>
              </div>
              <Badge variant="success">Live check</Badge>
            </div>
          )}
        </div>

        <div className="mt-4">
          <Button
            type="button"
            variant="secondary"
            disabled={isLoggingOut}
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
