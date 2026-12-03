import { LogOut, MapPinOff, ShieldAlert } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { usePassengerSession } from '../../hooks/usePassengerSession';

export function LocationReconnectPage() {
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
            <MapPinOff className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-white">Location check needed</h1>
            <p className="mt-1 text-sm leading-relaxed text-slate-300">
              Your Pune Metro presence is currently unverified. Protected train features stay locked
              until Metro verification succeeds.
            </p>
          </div>
        </div>
      </Card>

      <Card>
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-950/60 px-3.5 py-3">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="h-4 w-4 text-amber-300" />
              <div>
                <p className="text-sm font-medium text-slate-200">
                  {session?.displayName ?? 'Passenger'}
                </p>
                <p className="text-xs text-slate-400">Metro presence verification pending</p>
              </div>
            </div>
            <Badge variant="warning">LOCATION_UNVERIFIED</Badge>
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
            {isLoggingOut ? 'Ending session...' : 'Leave ride & log out'}
          </Button>
        </div>
      </Card>
    </div>
  );
}
