export type PassengerSessionStatus = 'LOCATION_CHECK_PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED';

export interface AuthenticatedPassengerSession {
  id: string;
  sessionId: string;
  displayName: string;
  normalizedDisplayName: string;
  status: PassengerSessionStatus;
  createdAt: Date;
  lastActivityAt: Date;
  expiresAt: Date;
  violationCount: number;
}

export interface PassengerSessionContext {
  passengerId: string;
  isMetroVerified: boolean;
}

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      passenger?: PassengerSessionContext;
      passengerSession?: AuthenticatedPassengerSession;
    }
  }
}

export {};
