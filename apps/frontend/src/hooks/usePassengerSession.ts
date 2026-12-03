import { useContext } from 'react';
import { SessionContext, type SessionContextValue } from '../features/sessions/session-context';

export function usePassengerSession(): SessionContextValue {
  const context = useContext(SessionContext);
  if (!context) {
    throw new Error('usePassengerSession must be used within a SessionProvider');
  }
  return context;
}
