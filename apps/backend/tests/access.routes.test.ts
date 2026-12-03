import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import type {
  LocationEventRepository,
  RecordLocationEventInput,
} from '../src/modules/access/location-event.repository.js';
import type { OutsideMetroViolationReporter } from '../src/modules/access/violation-reporter.port.js';
import { hashSessionSecret } from '../src/modules/sessions/session-crypto.js';
import { AppError } from '../src/shared/errors/app-error.js';
import { formatSessionCookieToken } from '../src/shared/utils/cookies.js';
import { InMemorySessionRepository } from './helpers/in-memory-session-repository.js';

const testEnv = parseEnv({
  NODE_ENV: 'test',
  PORT: '4000',
  API_PREFIX: '/api/v1',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/metooo_test',
  CORS_ORIGIN: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
  SESSION_COOKIE_NAME: 'metooo_sid',
  SESSION_MAX_AGE: '3600000',
  SESSION_COOKIE_SECURE: 'false',
  SESSION_COOKIE_SAME_SITE: 'lax',
  SESSION_HASH_SECRET: 'test-session-hash-secret-at-least-32-chars',
  LOCATION_MAX_ACCURACY_METERS: '150',
  LOCATION_MAX_AGE_SECONDS: '30',
  LOCATION_STALE_AFTER_SECONDS: '60',
  LOCATION_GRACE_PERIOD_SECONDS: '120',
  LOCATION_REQUIRED_SUCCESS_COUNT: '1',
  LOCATION_REVOKE_ON_OUTSIDE_AREA: 'true',
  LOCATION_REVOKE_ON_GRACE_EXPIRY: 'true',
});

const logger = createLogger({ level: 'silent', nodeEnv: 'test' });

class InMemoryLocationEventRepository implements LocationEventRepository {
  public readonly events: RecordLocationEventInput[] = [];

  async recordEvent(input: RecordLocationEventInput): Promise<void> {
    this.events.push(input);
  }
}

describe('Access & GPS Verification API (/api/access/*)', () => {
  const validSecret = 'access-test-secret-with-high-entropy-0123456789abcdef';
  const sessionId = '33333333-4444-4555-8666-777777777777';
  const cookieHeader = `metooo_sid=${formatSessionCookieToken(sessionId, validSecret)}`;

  async function seedPendingSession(
    repo: InMemorySessionRepository,
    now: Date,
    status: 'LOCATION_CHECK_PENDING' | 'ACTIVE' | 'LOCATION_UNVERIFIED' = 'LOCATION_CHECK_PENDING',
  ) {
    await repo.createPassengerSession({
      sessionId,
      sessionSecretHash: hashSessionSecret(validSecret, testEnv.SESSION_HASH_SECRET),
      displayName: 'PuneRider',
      normalizedDisplayName: 'punerider',
      status,
      createdAt: now,
      lastActivityAt: now,
      expiresAt: new Date(now.getTime() + 3_600_000),
    });
  }

  it('rejects unauthenticated, invalid, expired, and revoked cookies', async () => {
    const repo = new InMemorySessionRepository();
    const events = new InMemoryLocationEventRepository();
    let now = new Date('2026-06-01T10:00:00.000Z');
    const app = createApp({
      env: testEnv,
      logger,
      sessionRepository: repo,
      locationEventRepository: events,
      now: () => now,
    });

    const missing = await request(app)
      .post('/api/access/verify-location')
      .send({ latitude: 18.5312, longitude: 73.854, accuracy: 20, timestamp: now.getTime() });
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('SESSION_MISSING');

    const invalid = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', 'metooo_sid=bad.cookie')
      .send({ latitude: 18.5312, longitude: 73.854, accuracy: 20, timestamp: now.getTime() });
    expect(invalid.status).toBe(401);
    expect(invalid.body.error.code).toBe('SESSION_INVALID');

    await seedPendingSession(repo, now);
    now = new Date('2026-06-01T12:00:00.000Z'); // past 1h expiry
    const expired = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({ latitude: 18.5312, longitude: 73.854, accuracy: 20, timestamp: now.getTime() });
    expect(expired.status).toBe(401);
    expect(expired.body.error.code).toBe('SESSION_EXPIRED');

    // Reset expiry and revoke
    const stored = repo.sessions.get(sessionId)!;
    stored.expiresAt = new Date('2026-06-01T15:00:00.000Z');
    stored.status = 'ACCESS_REVOKED';
    stored.revokedAt = now;
    const revoked = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({ latitude: 18.5312, longitude: 73.854, accuracy: 20, timestamp: now.getTime() });
    expect(revoked.status).toBe(401);
    expect(revoked.body.error.code).toBe('SESSION_REVOKED');
  });

  it('activates session at station, records privacy-safe events without coordinates, and ignores frontend spoofing flags', async () => {
    const repo = new InMemorySessionRepository();
    const events = new InMemoryLocationEventRepository();
    const violationReporter: OutsideMetroViolationReporter = {
      reportConfirmedOutsideMetro: vi.fn(),
    };
    const now = new Date('2026-06-01T10:00:00.000Z');
    await seedPendingSession(repo, now);

    const app = createApp({
      env: testEnv,
      logger,
      sessionRepository: repo,
      locationEventRepository: events,
      violationReporter,
      now: () => now,
    });

    const res = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({
        latitude: 18.5312,
        longitude: 73.854,
        accuracy: 25,
        timestamp: now.getTime() - 1_000,
        isInsideMetro: false,
        stationId: 'spoofed-station',
      });

    expect(res.status).toBe(200);
    expect(res.body.code).toBe('LOCATION_VERIFIED');
    expect(res.body.data).toMatchObject({
      verified: true,
      sessionStatus: 'ACTIVE',
      verificationType: 'STATION',
      stationId: 'purple-shivaji-nagar',
      stationName: 'Shivaji Nagar',
      lineId: 'PURPLE',
      reasonCode: 'WITHIN_STATION_GEOFENCE',
    });

    expect(repo.sessions.get(sessionId)?.status).toBe('ACTIVE');
    expect(events.events).toHaveLength(1);
    expect(JSON.stringify(events.events[0])).not.toContain('18.5312');
    expect(JSON.stringify(events.events[0])).not.toContain('73.854');
    expect(violationReporter.reportConfirmedOutsideMetro).not.toHaveBeenCalled();
  });

  it('handles temporary GPS loss, grace period, re-verification recovery, and grace expiry', async () => {
    const repo = new InMemorySessionRepository();
    const events = new InMemoryLocationEventRepository();
    const violationReporter: OutsideMetroViolationReporter = {
      reportConfirmedOutsideMetro: vi.fn(),
    };
    let now = new Date('2026-06-01T10:00:00.000Z');
    await seedPendingSession(repo, now);

    const app = createApp({
      env: testEnv,
      logger,
      sessionRepository: repo,
      locationEventRepository: events,
      violationReporter,
      now: () => now,
    });

    // 1. Initial verification succeeds -> ACTIVE
    await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({ latitude: 18.5312, longitude: 73.854, accuracy: 20, timestamp: now.getTime() });
    expect(repo.sessions.get(sessionId)?.status).toBe('ACTIVE');

    // 2. Temporary tunnel GPS loss -> LOCATION_UNVERIFIED + grace started (no violation reported)
    now = new Date('2026-06-01T10:01:05.000Z');
    const lostRes = await request(app)
      .post('/api/access/location-lost')
      .set('Cookie', cookieHeader)
      .send({ reason: 'GPS_STALE' });

    expect(lostRes.status).toBe(200);
    expect(lostRes.body.data.sessionStatus).toBe('LOCATION_UNVERIFIED');
    expect(lostRes.body.data.graceStartedAt).toBe(now.toISOString());
    expect(violationReporter.reportConfirmedOutsideMetro).not.toHaveBeenCalled();

    // 3. Re-verification within grace period restores ACTIVE
    now = new Date('2026-06-01T10:01:40.000Z');
    const recoverRes = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({ latitude: 18.5267, longitude: 73.8576, accuracy: 30, timestamp: now.getTime() });
    expect(recoverRes.status).toBe(200);
    expect(recoverRes.body.data.sessionStatus).toBe('ACTIVE');
    expect(recoverRes.body.data.stationName).toBe('District Court');

    // 4. Another GPS loss, then grace period expires (> 120s) -> ACCESS_REVOKED on heartbeat/restore
    now = new Date('2026-06-01T10:03:00.000Z');
    await request(app)
      .post('/api/access/location-lost')
      .set('Cookie', cookieHeader)
      .send({ reason: 'TIMEOUT' });

    now = new Date('2026-06-01T10:05:30.000Z');
    const expiredGraceHb = await request(app)
      .post('/api/sessions/me/heartbeat')
      .set('Cookie', cookieHeader);
    expect(expiredGraceHb.status).toBe(401);
    expect(expiredGraceHb.body.error.code).toBe('SESSION_REVOKED');
    expect(repo.sessions.get(sessionId)?.status).toBe('ACCESS_REVOKED');
  });

  it('revokes access and reports to Submodule 1E boundary on confirmed outside-Metro reading', async () => {
    const repo = new InMemorySessionRepository();
    const events = new InMemoryLocationEventRepository();
    const reportMock = vi.fn().mockResolvedValue(undefined);
    const violationReporter: OutsideMetroViolationReporter = {
      reportConfirmedOutsideMetro: reportMock,
    };
    const now = new Date('2026-06-01T10:00:00.000Z');
    await seedPendingSession(repo, now);

    const app = createApp({
      env: testEnv,
      logger,
      sessionRepository: repo,
      locationEventRepository: events,
      violationReporter,
      now: () => now,
    });

    const outsideRes = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({
        latitude: 19.076,
        longitude: 72.8777,
        accuracy: 25,
        timestamp: now.getTime() - 1_000,
      });

    expect(outsideRes.status).toBe(200);
    expect(outsideRes.body.code).toBe('ACCESS_REVOKED');
    expect(outsideRes.body.data.sessionStatus).toBe('ACCESS_REVOKED');
    expect(outsideRes.body.data.reasonCode).toBe('OUTSIDE_APPROVED_AREA');
    expect(outsideRes.headers['set-cookie']?.[0]).toContain('metooo_sid=;');
    expect(reportMock).toHaveBeenCalledTimes(1);
    expect(reportMock).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionId,
        reasonCode: 'OUTSIDE_APPROVED_AREA',
      }),
    );
  });

  it('rejects out-of-order timestamps and handles concurrent verification safely', async () => {
    const repo = new InMemorySessionRepository();
    const events = new InMemoryLocationEventRepository();
    const now = new Date('2026-06-01T10:00:00.000Z');
    await seedPendingSession(repo, now);

    const app = createApp({
      env: testEnv,
      logger,
      sessionRepository: repo,
      locationEventRepository: events,
      now: () => now,
    });

    const newerTs = now.getTime() - 1_000;
    const olderTs = now.getTime() - 5_000;

    // Concurrent requests with same timestamp: only one wins the atomic timestamp guard
    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/access/verify-location')
        .set('Cookie', cookieHeader)
        .send({ latitude: 18.5312, longitude: 73.854, accuracy: 20, timestamp: newerTs }),
      request(app)
        .post('/api/access/verify-location')
        .set('Cookie', cookieHeader)
        .send({ latitude: 18.5312, longitude: 73.854, accuracy: 20, timestamp: newerTs }),
    ]);

    expect([resA.status, resB.status].sort((a, b) => a - b)).toEqual([200, 409]);

    // Older out-of-order reading must be rejected and cannot overwrite newer state
    const staleOrderRes = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({ latitude: 19.076, longitude: 72.8777, accuracy: 20, timestamp: olderTs });

    expect(staleOrderRes.status).toBe(409);
    expect(staleOrderRes.body.error.code).toBe('STALE_VERIFICATION_ORDER');
    expect(repo.sessions.get(sessionId)?.status).toBe('ACTIVE');
  });

  it('returns 503 DATABASE_UNAVAILABLE when database fails during location verification', async () => {
    const failingRepo = {
      ...new InMemorySessionRepository(),
      findSessionBySessionId: vi
        .fn()
        .mockRejectedValue(
          AppError.serviceUnavailable(
            'Database connection is temporarily unavailable',
            'DATABASE_UNAVAILABLE',
          ),
        ),
    } as unknown as InMemorySessionRepository;

    const app = createApp({ env: testEnv, logger, sessionRepository: failingRepo });
    const res = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({ latitude: 18.5312, longitude: 73.854, accuracy: 20, timestamp: Date.now() });

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
  });
});
