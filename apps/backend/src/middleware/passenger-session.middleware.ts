import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../shared/errors/app-error.js';

/**
 * Module 1 (Anonymous Session & Metro Access) Middleware Stub.
 *
 * Reads anonymous session headers (`x-passenger-id` and optional `x-metro-verified`)
 * so Module 2 can enforce passenger identity and metro access checks cleanly.
 * Replace this middleware with Module 1's signed session/token verifier when ready.
 */
export function passengerSessionMiddleware(
  req: Request,
  _res: Response,
  next: NextFunction,
): void {
  const rawPassengerId = req.header('x-passenger-id')?.trim();

  if (!rawPassengerId) {
    next(AppError.unauthorized('Missing x-passenger-id session header', 'SESSION_REQUIRED'));
    return;
  }

  if (rawPassengerId.length > 128) {
    next(AppError.badRequest('Invalid passenger session identifier', 'INVALID_SESSION'));
    return;
  }

  const verifiedHeader = req.header('x-metro-verified')?.trim().toLowerCase();
  const isMetroVerified = verifiedHeader === undefined ? true : verifiedHeader === 'true';

  const session = {
    passengerId: rawPassengerId,
    isMetroVerified,
  };

  req.passenger = session;
  req.passengerSession = session;

  next();
}

export function requireMetroVerified(req: Request, _res: Response, next: NextFunction): void {
  if (!req.passengerSession) {
    next(AppError.unauthorized('Passenger session not initialized', 'SESSION_REQUIRED'));
    return;
  }

  if (!req.passengerSession.isMetroVerified) {
    next(
      AppError.forbidden(
        'Metro access verification is required before starting a journey',
        'METRO_VERIFICATION_REQUIRED',
      ),
    );
    return;
  }

  next();
}
