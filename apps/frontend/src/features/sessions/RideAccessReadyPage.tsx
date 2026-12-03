import { CheckCircle2, LogOut, TrainFront } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { usePassengerSession } from '../../hooks/usePassengerSession';

/**
 * Protected route shell accessible only when the backend confirms `status === 'ACTIVE'`.
 */
export function RideAccessReadyPage() {
  const navigate = useNavigate();
  const { session, isLoggingOut, logout } = usePassengerSession();

  const handleLogout = async (): Promise<void> => {
    await logout();
    navigate('/', { replace: true });
  };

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
              Your anonymous passenger session is active and verified for Pune Metro features.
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
