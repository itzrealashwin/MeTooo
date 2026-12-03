import type { Logger } from 'pino';
import type { AppEnv } from '../../config/env.js';
import { AppError } from '../../shared/errors/app-error.js';
import type {
  AuthenticatedPassengerSession,
  PassengerSessionStatus,
} from '../../shared/types/express.d.js';
import type { SessionRepository } from '../sessions/sessions.repository.js';
import type { LocationEventRepository } from './location-event.repository.js';
import type { LocationEventResultCode } from './location-verification-event.model.js';
import type { MetroLineId } from './metro-geodata.js';
import {
  MetroPresenceVerificationService,
  type LocationReadingInput,
  type VerificationReasonCode,
  type VerificationType,
} from './metro-presence-verification.service.js';
import {
  LoggingOutsideMetroViolationReporter,
  type OutsideMetroViolationReporter,
} from './violation-reporter.port.js';

export interface VerifyLocationViolationInfo {
  recorded: boolean;
  duplicate: boolean;
  count: number;
  maxViolations: number;
  remainingViolations: number;
  windowHours: number;
}

export interface VerifyLocationSuspensionInfo {
  status: 'SUSPENDED';
  reason: string;
  startedAt: string;
  expiresAt: string;
  suspendedAt: string;
  suspendedUntil: string;
  remainingMs: number;
  remainingViolations: number;
  serverTime: string;
}

export interface VerifyLocationOutcome {
  verified: boolean;
  sessionStatus: PassengerSessionStatus;
  verificationType: VerificationType;
  reasonCode: VerificationReasonCode;
  stationId: string | null;
  stationName: string | null;
  lineId: MetroLineId | null;
  lastVerifiedAt: string | null;
  graceStartedAt: string | null;
  graceExpiresAt: string | null;
  requiredSuccessCount: number;
  consecutiveSuccessCount: number;
  cookieShouldClear: boolean;
  violation?: VerifyLocationViolationInfo;
  suspension?: VerifyLocationSuspensionInfo;
}

export interface LocationLostOutcome {
  sessionStatus: PassengerSessionStatus;
  reasonCode: LocationEventResultCode;
  graceStartedAt: string | null;
  graceExpiresAt: string | null;
  cookieShouldClear: boolean;
}

function mapLostReasonToEventCode(
  reason: 'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT' | 'GPS_STALE' | 'UNSUPPORTED',
): LocationEventResultCode {
  switch (reason) {
    case 'PERMISSION_DENIED':
      return 'GPS_PERMISSION_DENIED';
    case 'POSITION_UNAVAILABLE':
      return 'GPS_UNAVAILABLE';
    case 'TIMEOUT':
      return 'GPS_TIMEOUT';
    case 'GPS_STALE':
      return 'GPS_STALE_LOST';
    case 'UNSUPPORTED':
      return 'LOCATION_UNAVAILABLE';
  }
}

export class AccessService {
  private readonly verificationService: MetroPresenceVerificationService;
  private readonly violationReporter: OutsideMetroViolationReporter;

  constructor(
    private readonly sessionRepository: SessionRepository,
    private readonly eventRepository: LocationEventRepository,
    private readonly env: AppEnv,
    private readonly logger: Logger,
    options?: {
      verificationService?: MetroPresenceVerificationService;
      violationReporter?: OutsideMetroViolationReporter;
    },
  ) {
    this.verificationService =
      options?.verificationService ??
      new MetroPresenceVerificationService({
        policy: {
          geofenceEnabled: env.METRO_GEOFENCE_ENABLED,
          maxAccuracyMeters: env.LOCATION_MAX_ACCURACY_METERS,
          maxAgeMs: env.LOCATION_MAX_AGE_SECONDS * 1000,
          futureToleranceMs: env.LOCATION_FUTURE_TOLERANCE_SECONDS * 1000,
        },
      });
    this.violationReporter =
      options?.violationReporter ?? new LoggingOutsideMetroViolationReporter(logger);
  }

  private getEventExpiry(now: Date): Date {
    return new Date(now.getTime() + this.env.LOCATION_EVENT_RETENTION_SECONDS * 1000);
  }

  async verifyLocation(
    session: AuthenticatedPassengerSession,
    reading: LocationReadingInput,
    now: Date = new Date(),
    options?: {
      associatedIdentityReference?: string | null;
    },
  ): Promise<VerifyLocationOutcome> {
    if (
      session.lastClientLocationTimestamp !== null &&
      reading.timestamp <= session.lastClientLocationTimestamp
    ) {
      throw AppError.conflict(
        'A newer location reading has already been processed.',
        'STALE_VERIFICATION_ORDER',
      );
    }

    const result = this.verificationService.verifyCoordinates(reading, now);

    // Handle invalid / stale / inaccurate readings without counting them as outside-Metro violations.
    if (
      result.reasonCode === 'INVALID_COORDINATES' ||
      result.reasonCode === 'LOCATION_STALE' ||
      result.reasonCode === 'LOCATION_TOO_INACCURATE'
    ) {
      return this.handleNonUsableReading(session, reading.timestamp, result.reasonCode, now);
    }

    if (result.verified) {
      const nextSuccessCount = session.consecutiveLocationSuccessCount + 1;
      const meetsRequiredCount = nextSuccessCount >= this.env.LOCATION_REQUIRED_SUCCESS_COUNT;
      const nextStatus: PassengerSessionStatus = meetsRequiredCount
        ? 'ACTIVE'
        : session.status === 'ACTIVE'
          ? 'ACTIVE'
          : 'LOCATION_CHECK_PENDING';

      const lastVerifiedAt = meetsRequiredCount ? now : session.lastVerifiedAt;

      const updated = await this.sessionRepository.updateLocationVerificationState({
        sessionId: session.sessionId,
        expectedMinClientTimestamp: reading.timestamp,
        nextStatus,
        lastVerifiedAt,
        lastClientLocationTimestamp: reading.timestamp,
        consecutiveLocationSuccessCount: nextSuccessCount,
        locationGraceStartedAt: null,
        locationGraceExpiresAt: null,
        verifiedLineId: result.lineId,
        verifiedStationId: result.stationId,
        verifiedStationName: result.stationName,
      });

      if (!updated.updated) {
        this.throwConcurrentUpdateError(updated.session);
      }

      await this.eventRepository.recordEvent({
        sessionId: session.sessionId,
        verificationType: result.verificationType,
        resultCode: result.reasonCode,
        lineId: result.lineId,
        stationId: result.stationId,
        createdAt: now,
        expiresAt: this.getEventExpiry(now),
      });

      return {
        verified: meetsRequiredCount,
        sessionStatus: nextStatus,
        verificationType: result.verificationType,
        reasonCode: result.reasonCode,
        stationId: result.stationId,
        stationName: result.stationName,
        lineId: result.lineId,
        lastVerifiedAt: lastVerifiedAt ? lastVerifiedAt.toISOString() : null,
        graceStartedAt: null,
        graceExpiresAt: null,
        requiredSuccessCount: this.env.LOCATION_REQUIRED_SUCCESS_COUNT,
        consecutiveSuccessCount: nextSuccessCount,
        cookieShouldClear: false,
      };
    }

    // Confirmed OUTSIDE_APPROVED_AREA with a fresh, sufficiently accurate reading.
    const reportOutcome = await this.violationReporter.reportConfirmedOutsideMetro({
      sessionId: session.sessionId,
      verifiedAt: now,
      reasonCode: 'OUTSIDE_APPROVED_AREA',
      eventId: `outside:${session.sessionId}:${reading.timestamp}`,
      verificationReference: `verify:${session.sessionId}:${reading.timestamp}`,
      associatedIdentityReference: options?.associatedIdentityReference ?? null,
    });

    if (reportOutcome) {
      if (reportOutcome.suspended) {
        await this.eventRepository.recordEvent({
          sessionId: session.sessionId,
          verificationType: 'NONE',
          resultCode: 'OUTSIDE_APPROVED_AREA',
          lineId: null,
          stationId: null,
          createdAt: now,
          expiresAt: this.getEventExpiry(now),
        });

        const suspendedAtIso = reportOutcome.suspendedAt ?? now.toISOString();
        const suspendedUntilIso =
          reportOutcome.suspendedUntil ??
          new Date(now.getTime() + this.env.SUSPENSION_DURATION_HOURS * 3_600_000).toISOString();
        const remainingMs = Math.max(0, new Date(suspendedUntilIso).getTime() - now.getTime());

        this.logger.warn(
          {
            sessionId: session.sessionId,
            reasonCode: 'OUTSIDE_APPROVED_AREA',
            violationCount: reportOutcome.violationCount,
            suspendedUntil: suspendedUntilIso,
          },
          'Passenger session suspended after confirmed outside-Metro violation threshold',
        );

        return {
          verified: false,
          sessionStatus: 'SUSPENDED',
          verificationType: 'NONE',
          reasonCode: 'OUTSIDE_APPROVED_AREA',
          stationId: null,
          stationName: null,
          lineId: null,
          lastVerifiedAt: session.lastVerifiedAt ? session.lastVerifiedAt.toISOString() : null,
          graceStartedAt: null,
          graceExpiresAt: null,
          requiredSuccessCount: this.env.LOCATION_REQUIRED_SUCCESS_COUNT,
          consecutiveSuccessCount: 0,
          cookieShouldClear: false,
          violation: {
            recorded: reportOutcome.recorded,
            duplicate: reportOutcome.duplicate,
            count: reportOutcome.violationCount,
            maxViolations: reportOutcome.maxViolations,
            remainingViolations: 0,
            windowHours: reportOutcome.windowHours,
          },
          suspension: {
            status: 'SUSPENDED',
            reason: 'MAX_VIOLATIONS_REACHED',
            startedAt: suspendedAtIso,
            expiresAt: suspendedUntilIso,
            suspendedAt: suspendedAtIso,
            suspendedUntil: suspendedUntilIso,
            remainingMs,
            remainingViolations: 0,
            serverTime: now.toISOString(),
          },
        };
      }

      const updatedWarning = await this.sessionRepository.updateLocationVerificationState({
        sessionId: session.sessionId,
        expectedMinClientTimestamp: reading.timestamp,
        nextStatus: 'LOCATION_UNVERIFIED',
        lastVerifiedAt: null,
        lastClientLocationTimestamp: reading.timestamp,
        consecutiveLocationSuccessCount: 0,
        locationGraceStartedAt: null,
        locationGraceExpiresAt: null,
        verifiedLineId: null,
        verifiedStationId: null,
        verifiedStationName: null,
      });

      if (!updatedWarning.updated) {
        this.throwConcurrentUpdateError(updatedWarning.session);
      }

      await this.eventRepository.recordEvent({
        sessionId: session.sessionId,
        verificationType: 'NONE',
        resultCode: 'OUTSIDE_APPROVED_AREA',
        lineId: null,
        stationId: null,
        createdAt: now,
        expiresAt: this.getEventExpiry(now),
      });

      this.logger.info(
        {
          sessionId: session.sessionId,
          nextStatus: 'LOCATION_UNVERIFIED',
          reasonCode: 'OUTSIDE_APPROVED_AREA',
          violationCount: reportOutcome.violationCount,
          remainingViolations: reportOutcome.remainingViolations,
        },
        'Confirmed outside-Metro violation recorded; passenger warned',
      );

      return {
        verified: false,
        sessionStatus: 'LOCATION_UNVERIFIED',
        verificationType: 'NONE',
        reasonCode: 'OUTSIDE_APPROVED_AREA',
        stationId: null,
        stationName: null,
        lineId: null,
        lastVerifiedAt: null,
        graceStartedAt: null,
        graceExpiresAt: null,
        requiredSuccessCount: this.env.LOCATION_REQUIRED_SUCCESS_COUNT,
        consecutiveSuccessCount: 0,
        cookieShouldClear: false,
        violation: {
          recorded: reportOutcome.recorded,
          duplicate: reportOutcome.duplicate,
          count: reportOutcome.violationCount,
          maxViolations: reportOutcome.maxViolations,
          remainingViolations: reportOutcome.remainingViolations,
          windowHours: reportOutcome.windowHours,
        },
      };
    }

    const shouldRevoke = this.env.LOCATION_REVOKE_ON_OUTSIDE_AREA;
    const nextStatus: PassengerSessionStatus = shouldRevoke
      ? 'ACCESS_REVOKED'
      : 'LOCATION_UNVERIFIED';

    const updated = await this.sessionRepository.updateLocationVerificationState({
      sessionId: session.sessionId,
      expectedMinClientTimestamp: reading.timestamp,
      nextStatus,
      lastVerifiedAt: session.lastVerifiedAt,
      lastClientLocationTimestamp: reading.timestamp,
      consecutiveLocationSuccessCount: 0,
      locationGraceStartedAt: null,
      locationGraceExpiresAt: null,
      verifiedLineId: null,
      verifiedStationId: null,
      verifiedStationName: null,
      ...(shouldRevoke
        ? {
            revokedAt: now,
            revocationReason: 'OUTSIDE_APPROVED_AREA',
          }
        : {}),
    });

    if (!updated.updated) {
      this.throwConcurrentUpdateError(updated.session);
    }

    await this.eventRepository.recordEvent({
      sessionId: session.sessionId,
      verificationType: 'NONE',
      resultCode: 'OUTSIDE_APPROVED_AREA',
      lineId: null,
      stationId: null,
      createdAt: now,
      expiresAt: this.getEventExpiry(now),
    });

    this.logger.info(
      {
        sessionId: session.sessionId,
        nextStatus,
        reasonCode: 'OUTSIDE_APPROVED_AREA',
      },
      'Passenger location outside approved Pune Metro areas',
    );

    return {
      verified: false,
      sessionStatus: nextStatus,
      verificationType: 'NONE',
      reasonCode: 'OUTSIDE_APPROVED_AREA',
      stationId: null,
      stationName: null,
      lineId: null,
      lastVerifiedAt: session.lastVerifiedAt ? session.lastVerifiedAt.toISOString() : null,
      graceStartedAt: null,
      graceExpiresAt: null,
      requiredSuccessCount: this.env.LOCATION_REQUIRED_SUCCESS_COUNT,
      consecutiveSuccessCount: 0,
      cookieShouldClear: shouldRevoke,
    };
  }

  private async handleNonUsableReading(
    session: AuthenticatedPassengerSession,
    clientTimestamp: number,
    reasonCode: 'INVALID_COORDINATES' | 'LOCATION_STALE' | 'LOCATION_TOO_INACCURATE',
    now: Date,
  ): Promise<VerifyLocationOutcome> {
    const graceDurationMs = this.env.LOCATION_GRACE_PERIOD_SECONDS * 1000;
    const staleAfterMs = this.env.LOCATION_STALE_AFTER_SECONDS * 1000;

    let nextStatus: PassengerSessionStatus = 'LOCATION_UNVERIFIED';
    let graceStartedAt = session.locationGraceStartedAt;
    let graceExpiresAt = session.locationGraceExpiresAt;
    let revoked = false;

    const wasPreviouslyVerified =
      session.status === 'ACTIVE' || session.locationGraceStartedAt !== null;

    if (wasPreviouslyVerified) {
      const lastGoodMs = session.lastVerifiedAt?.getTime() ?? now.getTime();
      const staleExceeded = now.getTime() - lastGoodMs >= staleAfterMs;

      if (
        session.status === 'ACTIVE' &&
        !staleExceeded &&
        reasonCode === 'LOCATION_TOO_INACCURATE'
      ) {
        // Keep grace ready only when stale threshold hits, or transition to LOCATION_UNVERIFIED
        // if no usable fix has arrived within staleAfterMs.
        nextStatus = 'LOCATION_UNVERIFIED';
      }

      if (!graceStartedAt) {
        graceStartedAt = now;
        graceExpiresAt = new Date(now.getTime() + graceDurationMs);
      } else if (
        graceExpiresAt &&
        now.getTime() >= graceExpiresAt.getTime() &&
        this.env.LOCATION_REVOKE_ON_GRACE_EXPIRY
      ) {
        nextStatus = 'ACCESS_REVOKED';
        revoked = true;
      }
    }

    const updated = await this.sessionRepository.updateLocationVerificationState({
      sessionId: session.sessionId,
      expectedMinClientTimestamp: clientTimestamp,
      nextStatus,
      lastVerifiedAt: session.lastVerifiedAt,
      lastClientLocationTimestamp: clientTimestamp,
      consecutiveLocationSuccessCount: 0,
      locationGraceStartedAt: revoked ? null : graceStartedAt,
      locationGraceExpiresAt: revoked ? null : graceExpiresAt,
      verifiedLineId: revoked ? null : session.verifiedLineId,
      verifiedStationId: revoked ? null : session.verifiedStationId,
      verifiedStationName: revoked ? null : session.verifiedStationName,
      ...(revoked
        ? {
            revokedAt: now,
            revocationReason: 'LOCATION_GRACE_PERIOD_EXPIRED',
          }
        : {}),
    });

    if (!updated.updated) {
      this.throwConcurrentUpdateError(updated.session);
    }

    await this.eventRepository.recordEvent({
      sessionId: session.sessionId,
      verificationType: 'NONE',
      resultCode: revoked ? 'LOCATION_GRACE_EXPIRED' : reasonCode,
      lineId: null,
      stationId: null,
      createdAt: now,
      expiresAt: this.getEventExpiry(now),
    });

    return {
      verified: false,
      sessionStatus: nextStatus,
      verificationType: 'NONE',
      reasonCode,
      stationId: null,
      stationName: null,
      lineId: null,
      lastVerifiedAt: session.lastVerifiedAt ? session.lastVerifiedAt.toISOString() : null,
      graceStartedAt: !revoked && graceStartedAt ? graceStartedAt.toISOString() : null,
      graceExpiresAt: !revoked && graceExpiresAt ? graceExpiresAt.toISOString() : null,
      requiredSuccessCount: this.env.LOCATION_REQUIRED_SUCCESS_COUNT,
      consecutiveSuccessCount: 0,
      cookieShouldClear: revoked,
    };
  }

  async reportLocationLost(
    session: AuthenticatedPassengerSession,
    reason: 'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT' | 'GPS_STALE' | 'UNSUPPORTED',
    now: Date = new Date(),
  ): Promise<LocationLostOutcome> {
    const graceDurationMs = this.env.LOCATION_GRACE_PERIOD_SECONDS * 1000;
    const hadPriorVerification =
      session.status === 'ACTIVE' || session.locationGraceStartedAt !== null;

    let nextStatus: PassengerSessionStatus = 'LOCATION_UNVERIFIED';
    let graceStartedAt = session.locationGraceStartedAt;
    let graceExpiresAt = session.locationGraceExpiresAt;
    let revoked = false;

    if (hadPriorVerification) {
      if (!graceStartedAt) {
        graceStartedAt = now;
        graceExpiresAt = new Date(now.getTime() + graceDurationMs);
      } else if (
        graceExpiresAt &&
        now.getTime() >= graceExpiresAt.getTime() &&
        this.env.LOCATION_REVOKE_ON_GRACE_EXPIRY
      ) {
        nextStatus = 'ACCESS_REVOKED';
        revoked = true;
      }
    }

    const updated = await this.sessionRepository.updateLocationVerificationState({
      sessionId: session.sessionId,
      nextStatus,
      lastVerifiedAt: session.lastVerifiedAt,
      consecutiveLocationSuccessCount: 0,
      locationGraceStartedAt: revoked ? null : graceStartedAt,
      locationGraceExpiresAt: revoked ? null : graceExpiresAt,
      verifiedLineId: revoked ? null : session.verifiedLineId,
      verifiedStationId: revoked ? null : session.verifiedStationId,
      verifiedStationName: revoked ? null : session.verifiedStationName,
      ...(revoked
        ? {
            revokedAt: now,
            revocationReason: 'LOCATION_GRACE_PERIOD_EXPIRED',
          }
        : {}),
    });

    if (!updated.updated) {
      this.throwConcurrentUpdateError(updated.session);
    }

    const eventCode = revoked ? 'LOCATION_GRACE_EXPIRED' : mapLostReasonToEventCode(reason);

    await this.eventRepository.recordEvent({
      sessionId: session.sessionId,
      verificationType: 'NONE',
      resultCode: eventCode,
      lineId: null,
      stationId: null,
      createdAt: now,
      expiresAt: this.getEventExpiry(now),
    });

    return {
      sessionStatus: nextStatus,
      reasonCode: eventCode,
      graceStartedAt: !revoked && graceStartedAt ? graceStartedAt.toISOString() : null,
      graceExpiresAt: !revoked && graceExpiresAt ? graceExpiresAt.toISOString() : null,
      cookieShouldClear: revoked,
    };
  }

  private throwConcurrentUpdateError(
    latestSession: { status: PassengerSessionStatus } | null,
  ): never {
    if (
      latestSession &&
      (latestSession.status === 'ACCESS_REVOKED' || latestSession.status === 'REVOKED')
    ) {
      throw AppError.unauthorized('Session has been revoked.', 'SESSION_REVOKED');
    }

    if (latestSession && latestSession.status === 'EXPIRED') {
      throw AppError.unauthorized('Session has expired.', 'SESSION_EXPIRED');
    }

    if (latestSession && latestSession.status === 'SUSPENDED') {
      throw AppError.forbidden('Access is currently suspended.', 'ACCESS_SUSPENDED');
    }

    throw AppError.conflict(
      'A newer location reading has already been processed.',
      'STALE_VERIFICATION_ORDER',
    );
  }
}
