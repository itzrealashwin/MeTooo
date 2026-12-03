import { createContext } from 'react';
import type { LocationLostResponseData, VerifyLocationResponseData } from '../access/access.api';
import type {
  AnonymousPassengerSession,
  SessionLifecycleState,
  SuspensionDetails,
} from './sessions.api';

export type SessionInitStatus = 'loading' | 'ready';

export interface SessionContextValue {
  initStatus: SessionInitStatus;
  lifecycleState: SessionLifecycleState;
  session: AnonymousPassengerSession | null;
  lastVerification: VerifyLocationResponseData | null;
  lastLocationLost: LocationLostResponseData | null;
  suspensionInfo: SuspensionDetails | null;
  isLoggingOut: boolean;
  setSession: (session: AnonymousPassengerSession) => void;
  applyVerificationOutcome: (outcome: VerifyLocationResponseData) => void;
  applyLocationLostOutcome: (outcome: LocationLostResponseData) => void;
  applySuspensionError: (error: unknown) => boolean;
  refreshSessionStatus: () => Promise<void>;
  clearSession: () => void;
  resetToNew: () => void;
  logout: () => Promise<void>;
}

export const SessionContext = createContext<SessionContextValue | null>(null);
