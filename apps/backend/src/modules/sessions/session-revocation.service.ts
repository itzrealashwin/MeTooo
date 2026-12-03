import type { Logger } from 'pino';
import type { SessionRepository } from './sessions.repository.js';

export type SessionRevocationReason =
  'PASSENGER_LOGOUT' | 'VIOLATION_THRESHOLD_EXCEEDED' | 'SECURITY_REVOCATION' | 'ADMIN_REVOCATION';

/**
 * Reusable backend service for revoking anonymous passenger sessions.
 * Exposed for passenger logout and trusted backend modules (e.g., Submodule 1E),
 * never exposed as a public admin revocation API.
 */
export class SessionRevocationService {
  constructor(
    private readonly repository: SessionRepository,
    private readonly logger: Logger,
  ) {}

  async revokeSession(
    sessionId: string,
    reason: SessionRevocationReason | string,
    revokedAt: Date = new Date(),
  ): Promise<{ revoked: boolean; alreadyRevoked: boolean }> {
    const result = await this.repository.revokeSession({
      sessionId,
      reason,
      revokedAt,
    });

    if (result.found && !result.alreadyRevoked) {
      this.logger.info({ sessionId, reason }, 'Anonymous passenger session revoked');
    }

    return {
      revoked: result.found,
      alreadyRevoked: result.alreadyRevoked,
    };
  }
}
