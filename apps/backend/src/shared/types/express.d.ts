export type PassengerSessionStatus =
  | 'LOCATION_CHECK_PENDING'
  | 'LOCATION_UNVERIFIED'
  | 'ACTIVE'
  | 'SUSPENDED'
  | 'ACCESS_REVOKED'
  | 'REVOKED'
  | 'EXPIRED';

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
