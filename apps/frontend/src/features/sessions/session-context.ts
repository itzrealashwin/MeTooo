import { createContext } from 'react';
import type { LocationLostResponseData, VerifyLocationResponseData } from '../access/access.api';
import type { AnonymousPassengerSession, SessionLifecycleState } from './sessions.api';

export type SessionInitStatus = 'loading' | 'ready';

export interface SessionContextValue {
  initStatus: SessionInitStatus;
  lifecycleState: SessionLifecycleState;
  session: AnonymousPassengerSession | null;
  lastVerification: VerifyLocationResponseData | null;
  lastLocationLost: LocationLostResponseData | null;
  isLoggingOut: boolean;
  setSession: (session: AnonymousPassengerSession) => void;
  applyVerificationOutcome: (outcome: VerifyLocationResponseData) => void;
  applyLocationLostOutcome: (outcome: LocationLostResponseData) => void;
  clearSession: () => void;
  resetToNew: () => void;
  logout: () => Promise<void>;
}

export const SessionContext = createContext<SessionContextValue | null>(null);
