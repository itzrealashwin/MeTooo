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

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      passengerSession?: AuthenticatedPassengerSession;
    }
  }
}

export {};
