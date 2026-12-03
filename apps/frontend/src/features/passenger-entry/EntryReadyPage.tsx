import { Navigate, useLocation } from 'react-router-dom';
import { usePassengerSession } from '../../hooks/usePassengerSession';
import { MetroVerificationView } from '../access/MetroVerificationView';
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
 * Initial Metro presence verification route (`LOCATION_CHECK_PENDING`).
 */
export function EntryReadyPage() {
  const location = useLocation();
  const { session } = usePassengerSession();

  const activeSession = session ?? extractNavigationSession(location.state);

  if (!activeSession) {
    return <Navigate to="/" replace />;
  }

  return <MetroVerificationView session={activeSession} mode="initial" />;
}
