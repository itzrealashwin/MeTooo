import { Navigate } from 'react-router-dom';
import { usePassengerSession } from '../../hooks/usePassengerSession';
import { MetroVerificationView } from '../access/MetroVerificationView';

export function LocationReconnectPage() {
  const { session } = usePassengerSession();

  if (!session) {
    return <Navigate to="/" replace />;
  }

  return <MetroVerificationView session={session} mode="reconnect" />;
}
