import type { Request, Response } from 'express';
import type { AppEnv } from '../../config/env.js';
import { AppError } from '../../shared/errors/app-error.js';
import { sendSuccess } from '../../shared/types/api-response.js';
import { clearSessionCookie } from '../../shared/utils/cookies.js';
import { deriveSupportingIdentityReference } from '../violations/access-ban.service.js';
import type { ReportLocationLostBody, VerifyLocationBody } from './access.schema.js';
import type { AccessService } from './access.service.js';

export class AccessController {
  constructor(
    private readonly accessService: AccessService,
    private readonly env: AppEnv,
    private readonly now: () => Date = () => new Date(),
  ) {}

  verifyLocation = async (req: Request, res: Response): Promise<void> => {
    if (!req.passengerSession) {
      throw AppError.unauthorized('Authentication is required.', 'AUTHENTICATION_REQUIRED');
    }

    const body = req.body as VerifyLocationBody;
    const associatedIdentityReference = deriveSupportingIdentityReference(
      req.ip,
      this.env.IP_HMAC_SECRET,
    );

    const outcome = await this.accessService.verifyLocation(
      req.passengerSession,
      {
        latitude: body.latitude,
        longitude: body.longitude,
        accuracy: body.accuracy,
        timestamp: body.timestamp,
      },
      this.now(),
      {
        associatedIdentityReference,
      },
    );

    if (outcome.cookieShouldClear) {
      clearSessionCookie(res, this.env);
    }

    if (outcome.sessionStatus === 'SUSPENDED' && outcome.suspension) {
      throw AppError.forbidden(
        'Access has been temporarily suspended for 24 hours due to repeated confirmed outside-Metro violations.',
        'ACCESS_SUSPENDED',
        outcome.suspension,
        true,
      );
    }

    const code = outcome.verified
      ? 'LOCATION_VERIFIED'
      : outcome.sessionStatus === 'ACCESS_REVOKED'
        ? 'ACCESS_REVOKED'
        : outcome.reasonCode;

    sendSuccess(req, res, {
      statusCode: 200,
      code,
      message: outcome.verified
        ? 'Metro presence verified'
        : 'Metro presence could not be verified',
      data: {
        verified: outcome.verified,
        sessionStatus: outcome.sessionStatus,
        verificationType: outcome.verificationType,
        reasonCode: outcome.reasonCode,
        stationId: outcome.stationId,
        stationName: outcome.stationName,
        lineId: outcome.lineId,
        lastVerifiedAt: outcome.lastVerifiedAt,
        graceStartedAt: outcome.graceStartedAt,
        graceExpiresAt: outcome.graceExpiresAt,
        requiredSuccessCount: outcome.requiredSuccessCount,
        consecutiveSuccessCount: outcome.consecutiveSuccessCount,
        ...(outcome.violation ? { violation: outcome.violation } : {}),
      },
    });
  };

  reportLocationLost = async (req: Request, res: Response): Promise<void> => {
    if (!req.passengerSession) {
      throw AppError.unauthorized('Authentication is required.', 'AUTHENTICATION_REQUIRED');
    }

    const { reason } = req.body as ReportLocationLostBody;
    const outcome = await this.accessService.reportLocationLost(
      req.passengerSession,
      reason,
      this.now(),
    );

    if (outcome.cookieShouldClear) {
      clearSessionCookie(res, this.env);
    }

    sendSuccess(req, res, {
      statusCode: 200,
      code:
        outcome.sessionStatus === 'ACCESS_REVOKED' ? 'ACCESS_REVOKED' : 'LOCATION_STATUS_UPDATED',
      message:
        outcome.sessionStatus === 'ACCESS_REVOKED'
          ? 'Location grace period expired; access revoked'
          : 'Location status updated to unverified',
      data: {
        sessionStatus: outcome.sessionStatus,
        reasonCode: outcome.reasonCode,
        graceStartedAt: outcome.graceStartedAt,
        graceExpiresAt: outcome.graceExpiresAt,
      },
    });
  };
}
