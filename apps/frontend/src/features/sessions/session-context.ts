import { createContext } from 'react';
import type { AnonymousPassengerSession } from './sessions.api';

export interface SessionContextValue {
  session: AnonymousPassengerSession | null;
  setSession: (session: AnonymousPassengerSession) => void;
  clearSession: () => void;
}

export const SessionContext = createContext<SessionContextValue | null>(null);
