import { createContext } from 'react';
import type { AnonymousPassengerSession, SessionLifecycleState } from './sessions.api';

export type SessionInitStatus = 'loading' | 'ready';

export interface SessionContextValue {
  initStatus: SessionInitStatus;
  lifecycleState: SessionLifecycleState;
  session: AnonymousPassengerSession | null;
  isLoggingOut: boolean;
  setSession: (session: AnonymousPassengerSession) => void;
  clearSession: () => void;
  resetToNew: () => void;
  logout: () => Promise<void>;
}

export const SessionContext = createContext<SessionContextValue | null>(null);
