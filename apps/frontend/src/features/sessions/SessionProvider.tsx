import { useState, type ReactNode } from 'react';
import { SessionContext } from './session-context';
import type { AnonymousPassengerSession } from './sessions.api';

export interface SessionProviderProps {
  children: ReactNode;
}

/**
 * Holds only sanitized anonymous session metadata in memory.
 * Authentication relies on the backend-issued HttpOnly cookie;
 * session secrets are never stored in browser storage or JS state.
 */
export function SessionProvider({ children }: SessionProviderProps) {
  const [session, setSessionState] = useState<AnonymousPassengerSession | null>(null);

  const setSession = (nextSession: AnonymousPassengerSession): void => {
    setSessionState(nextSession);
  };

  const clearSession = (): void => {
    setSessionState(null);
  };

  return (
    <SessionContext.Provider value={{ session, setSession, clearSession }}>
      {children}
    </SessionContext.Provider>
  );
}
