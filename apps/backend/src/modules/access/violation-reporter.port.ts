import type { Logger } from 'pino';

export interface ConfirmedOutsideMetroReport {
  sessionId: string;
  verifiedAt: Date;
  reasonCode: 'OUTSIDE_APPROVED_AREA';
}

/**
 * Integration boundary for Submodule 1E (Violation Tracking & Suspension).
 *
 * Strictly receives ONLY fresh, sufficiently accurate readings confirmed
 * outside all approved Metro areas. Never called for permission denial,
 * inaccurate GPS, stale readings, tunnel GPS loss, or network errors.
 */
export interface OutsideMetroViolationReporter {
  reportConfirmedOutsideMetro(report: ConfirmedOutsideMetroReport): Promise<void>;
}

export class LoggingOutsideMetroViolationReporter implements OutsideMetroViolationReporter {
  constructor(private readonly logger: Logger) {}

  async reportConfirmedOutsideMetro(report: ConfirmedOutsideMetroReport): Promise<void> {
    this.logger.info(
      {
        sessionId: report.sessionId,
        reasonCode: report.reasonCode,
        verifiedAt: report.verifiedAt.toISOString(),
      },
      'Confirmed outside-Metro event recorded at Submodule 1E boundary',
    );
  }
}
