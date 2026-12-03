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
  lastVerifiedAt: Date | null;
  lastClientLocationTimestamp: number | null;
  consecutiveLocationSuccessCount: number;
  locationGraceStartedAt: Date | null;
  locationGraceExpiresAt: Date | null;
  verifiedLineId: string | null;
  verifiedStationId: string | null;
  verifiedStationName: string | null;
}

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      passengerSession?: AuthenticatedPassengerSession;
      adminActor?: {
        adminId: string;
      };
    }
  }
}

export {};
