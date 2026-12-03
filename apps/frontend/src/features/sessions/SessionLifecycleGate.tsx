import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Card } from '../../components/ui/Card';
import { usePassengerSession } from '../../hooks/usePassengerSession';
import type { SessionLifecycleState } from './sessions.api';

const TARGET_ROUTE_BY_LIFECYCLE: Record<SessionLifecycleState, string> = {
  NEW: '/',
  LOCATION_CHECK_PENDING: '/entry/next',
  LOCATION_UNVERIFIED: '/verification/reconnect',
  ACTIVE: '/ride',
  ACCESS_REVOKED: '/session/revoked',
  SUSPENDED: '/session/suspended',
  EXPIRED: '/session/expired',
};

export interface SessionLifecycleGateProps {
  children: ReactNode;
  bypassRedirect?: boolean;
}

/**
 * Enforces centralized session initialization and status-based navigation guards.
 * Never allows unverified (`LOCATION_CHECK_PENDING` / `LOCATION_UNVERIFIED`) or
 * inactive sessions into protected passenger routes.
 */
export function SessionLifecycleGate({
  children,
  bypassRedirect = false,
}: SessionLifecycleGateProps) {
  const location = useLocation();
  const { initStatus, lifecycleState } = usePassengerSession();

  if (bypassRedirect) {
    return <>{children}</>;
  }

  if (initStatus === 'loading') {
    return (
      <Card>
        <div className="flex items-center gap-3 py-2">
          <Loader2 className="h-5 w-5 animate-spin text-violet-400" />
          <div>
            <p className="text-sm font-semibold text-slate-100">Checking ride session</p>
            <p className="text-xs text-slate-400">Verifying your Metooo session status...</p>
          </div>
        </div>
      </Card>
    );
  }

  const requiredPath = TARGET_ROUTE_BY_LIFECYCLE[lifecycleState];
  if (location.pathname !== requiredPath) {
    return <Navigate to={requiredPath} replace />;
  }

  return <>{children}</>;
}
