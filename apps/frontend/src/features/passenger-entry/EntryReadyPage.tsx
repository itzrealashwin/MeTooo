import { CheckCircle2, LogOut, MapPin, UserRound } from 'lucide-react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { usePassengerEntry } from '../../hooks/usePassengerEntry';
import { usePassengerSession } from '../../hooks/usePassengerSession';
import type { AnonymousPassengerSession } from '../sessions/sessions.api';

function extractNavigationSession(state: unknown): AnonymousPassengerSession | null {
  if (!state || typeof state !== 'object') {
    return null;
  }

  const candidate = (state as { session?: unknown }).session;
  if (!candidate || typeof candidate !== 'object') {
    return null;
  }

  const record = candidate as Record<string, unknown>;
  if (
    typeof record.sessionId === 'string' &&
    record.sessionId.length > 0 &&
    typeof record.displayName === 'string' &&
    record.displayName.length > 0 &&
    typeof record.status === 'string'
  ) {
    return candidate as AnonymousPassengerSession;
  }

  return null;
}

/**
 * Integration boundary handoff for Submodule 1D (Metro Access Verification).
 * Blocks direct access if no sanitized anonymous session is held in memory.
 */
export function EntryReadyPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { session, isLoggingOut, logout } = usePassengerSession();
  const { clearEntry } = usePassengerEntry();

  const activeSession = session ?? extractNavigationSession(location.state);

  if (!activeSession) {
    return <Navigate to="/" replace />;
  }

  const handleLogout = async (): Promise<void> => {
    clearEntry();
    await logout();
    navigate('/', { replace: true });
  };

  return (
    <div className="space-y-4">
      <Card className="border-violet-800/50 bg-gradient-to-br from-violet-950/60 via-slate-900 to-sky-950/40">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-600/20 text-violet-300">
            <CheckCircle2 className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white">Anonymous session created</h1>
            <p className="mt-1 text-sm leading-relaxed text-slate-300">
              Your session is active via an HttpOnly cookie and ready for Pune Metro access
              verification.
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              <UserRound className="h-4 w-4 text-slate-400" />
              <div>
                <p className="text-sm font-medium text-slate-200">{activeSession.displayName}</p>
                <p className="text-xs text-slate-400">
                  Session ID: <code className="text-slate-300">{activeSession.sessionId}</code>
                </p>
              </div>
            </div>
            <Badge variant="warning">{activeSession.status}</Badge>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              <MapPin className="h-4 w-4 text-sky-400" />
              <div>
                <p className="text-sm font-medium text-slate-200">Next Verification Step</p>
                <p className="text-xs text-slate-400">
                  Metro station &amp; corridor check (Submodule 1D)
                </p>
              </div>
            </div>
            <Badge variant="neutral">Pending</Badge>
          </div>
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
