export interface PassengerSessionContext {
  passengerId: string;
  isMetroVerified: boolean;
}

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      passengerSession?: PassengerSessionContext;
    }
  }
}

export {};
