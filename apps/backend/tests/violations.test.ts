import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { createErrorMiddleware } from '../src/middleware/error.middleware.js';
import {
  createMetroAccessGuard,
  createSessionAuthMiddleware,
} from '../src/middleware/session-auth.middleware.js';
import type {
  LocationEventRepository,
  RecordLocationEventInput,
} from '../src/modules/access/location-event.repository.js';
import { hashSessionSecret } from '../src/modules/sessions/session-crypto.js';
import {
  AccessBanService,
  deriveSupportingIdentityReference,
} from '../src/modules/violations/access-ban.service.js';
import { AccessViolationService } from '../src/modules/violations/access-violation.service.js';
import { AppError } from '../src/shared/errors/app-error.js';
import { formatSessionCookieToken } from '../src/shared/utils/cookies.js';
import { InMemorySessionRepository } from './helpers/in-memory-session-repository.js';
import { InMemoryViolationsRepository } from './helpers/in-memory-violations-repository.js';

const ADMIN_TOKEN = 'test-admin-secret-token-0123456789';

function buildEnv(overrides: Record<string, string> = {}) {
  return parseEnv({
    NODE_ENV: 'test',
    PORT: '4000',
    API_PREFIX: '/api/v1',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/metooo_test',
    CORS_ORIGIN: 'http://localhost:5173',
    LOG_LEVEL: 'silent',
    SESSION_COOKIE_NAME: 'metooo_sid',
    SESSION_MAX_AGE: String(7 * 24 * 3_600_000),
    SESSION_IDLE_TIMEOUT_MS: '0',
    SESSION_COOKIE_SECURE: 'false',
    SESSION_COOKIE_SAME_SITE: 'lax',
    SESSION_HASH_SECRET: 'test-session-hash-secret-at-least-32-chars',
    LOCATION_MAX_ACCURACY_METERS: '150',
    LOCATION_MAX_AGE_SECONDS: '30',
    LOCATION_STALE_AFTER_SECONDS: '60',
    LOCATION_GRACE_PERIOD_SECONDS: '120',
    LOCATION_REQUIRED_SUCCESS_COUNT: '1',
    MAX_VIOLATIONS: '5',
    VIOLATION_WINDOW_HOURS: '24',
    SUSPENSION_DURATION_HOURS: '24',
    VIOLATION_RETENTION_DAYS: '30',
    IP_HMAC_SECRET: 'test-ip-hmac-secret-at-least-32-characters',
    ADMIN_API_TOKEN: ADMIN_TOKEN,
    ...overrides,
  });
}

const logger = createLogger({ level: 'silent', nodeEnv: 'test' });

class InMemoryLocationEventRepository implements LocationEventRepository {
  public readonly events: RecordLocationEventInput[] = [];

  async recordEvent(input: RecordLocationEventInput): Promise<void> {
    this.events.push(input);
  }
}

describe('Submodule 1E: Violation tracking, temporary suspension, and ban management', () => {
  const validSecret = 'violations-test-secret-with-high-entropy-0123456789abcdef';
  const sessionId = '44444444-5555-4666-8777-888888888888';
  const cookieHeader = `metooo_sid=${formatSessionCookieToken(sessionId, validSecret)}`;

  // Coordinates outside Pune Metro (Mumbai) and inside Pune Metro (Shivajinagar station)
  const outsideMetroCoords = { latitude: 19.076, longitude: 72.8777, accuracy: 20 };
  const insideMetroCoords = { latitude: 18.5312, longitude: 73.854, accuracy: 20 };

  async function seedSession(
    sessionRepo: InMemorySessionRepository,
    now: Date,
    id = sessionId,
    status: 'LOCATION_CHECK_PENDING' | 'ACTIVE' | 'LOCATION_UNVERIFIED' = 'LOCATION_CHECK_PENDING',
  ) {
    await sessionRepo.createPassengerSession({
      sessionId: id,
      sessionSecretHash: hashSessionSecret(validSecret, buildEnv().SESSION_HASH_SECRET),
      displayName: 'MetroRider',
      normalizedDisplayName: 'metrorider',
      status,
      createdAt: now,
      lastActivityAt: now,
      expiresAt: new Date(now.getTime() + 7 * 24 * 3_600_000),
    });
  }

  it('records 1 confirmed violation on OUTSIDE_APPROVED_AREA, warns passenger, and does not suspend', async () => {
    const env = buildEnv();
    const sessionRepo = new InMemorySessionRepository();
    const violationsRepo = new InMemoryViolationsRepository();
    const eventRepo = new InMemoryLocationEventRepository();
    const now = new Date('2026-06-01T10:00:00.000Z');
    await seedSession(sessionRepo, now);

    const app = createApp({
      env,
      logger,
      sessionRepository: sessionRepo,
      locationEventRepository: eventRepo,
      violationsRepository: violationsRepo,
      now: () => now,
    });

    const res = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({ ...outsideMetroCoords, timestamp: now.getTime() });

    expect(res.status).toBe(200);
    expect(res.body.code).toBe('OUTSIDE_APPROVED_AREA');
    expect(res.body.data.verified).toBe(false);
    expect(res.body.data.sessionStatus).toBe('LOCATION_UNVERIFIED');
    expect(res.body.data.violation).toEqual({
      recorded: true,
      duplicate: false,
      count: 1,
      maxViolations: 5,
      remainingViolations: 4,
      windowHours: 24,
    });

    expect(violationsRepo.violationsByEventId.size).toBe(1);
    const saved = Array.from(violationsRepo.violationsByEventId.values())[0]!;
    expect(saved.reasonCode).toBe('OUTSIDE_APPROVED_AREA');
    expect(JSON.stringify(saved)).not.toContain('19.076');
    expect(JSON.stringify(saved)).not.toContain('72.8777');
    expect(sessionRepo.sessions.get(sessionId)?.status).toBe('LOCATION_UNVERIFIED');
    expect(sessionRepo.sessions.get(sessionId)?.violationCount).toBe(1);
    expect(violationsRepo.bansById.size).toBe(0);
  });

  it('rejects invalid confirmed violation reason codes at the service boundary', async () => {
    const env = buildEnv();
    const sessionRepo = new InMemorySessionRepository();
    const violationsRepo = new InMemoryViolationsRepository();
    const now = new Date('2026-06-01T10:00:00.000Z');
    await seedSession(sessionRepo, now);

    const violationService = new AccessViolationService(violationsRepo, sessionRepo, env, logger);

    await expect(
      violationService.recordConfirmedViolation({
        sessionId,
        eventId: 'bad-reason-evt-1',
        reasonCode: 'PERMISSION_DENIED',
        verificationReference: 'verify-ref-1',
      }),
    ).rejects.toMatchObject({
      statusCode: 400,
      code: 'INVALID_VIOLATION_REASON',
    });

    expect(violationsRepo.violationsByEventId.size).toBe(0);
  });

  it('never counts permission denial, stale GPS, poor accuracy, GPS loss, duplicate timestamp, or invalid input as violations', async () => {
    const env = buildEnv();
    const sessionRepo = new InMemorySessionRepository();
    const violationsRepo = new InMemoryViolationsRepository();
    const eventRepo = new InMemoryLocationEventRepository();
    let now = new Date('2026-06-01T10:00:00.000Z');
    await seedSession(sessionRepo, now);

    const app = createApp({
      env,
      logger,
      sessionRepository: sessionRepo,
      locationEventRepository: eventRepo,
      violationsRepository: violationsRepo,
      now: () => now,
    });

    // 1. Permission denied / GPS unavailable / timeout / stale loss via location-lost
    for (const reason of [
      'PERMISSION_DENIED',
      'POSITION_UNAVAILABLE',
      'TIMEOUT',
      'GPS_STALE',
      'UNSUPPORTED',
    ]) {
      const lostRes = await request(app)
        .post('/api/access/location-lost')
        .set('Cookie', cookieHeader)
        .send({ reason });
      expect(lostRes.status).toBe(200);
    }

    // 2. Poor GPS accuracy (500m > 150m threshold)
    now = new Date('2026-06-01T10:00:10.000Z');
    const inaccurate = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({ latitude: 19.076, longitude: 72.8777, accuracy: 500, timestamp: now.getTime() });
    expect(inaccurate.status).toBe(200);
    expect(inaccurate.body.data.reasonCode).toBe('LOCATION_TOO_INACCURATE');

    // 3. Stale GPS reading (> 30s threshold, reading from 60s before now while maintaining monotonic > 10s timestamp)
    now = new Date('2026-06-01T10:02:00.000Z');
    const trulyStale = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({
        latitude: 19.076,
        longitude: 72.8777,
        accuracy: 20,
        timestamp: now.getTime() - 60_000,
      });
    expect(trulyStale.status).toBe(200);
    expect(trulyStale.body.data.reasonCode).toBe('LOCATION_STALE');

    // 4. Unchanged / duplicate client timestamp -> 409 conflict, not a violation
    const unchanged = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({
        latitude: 19.076,
        longitude: 72.8777,
        accuracy: 20,
        timestamp: now.getTime() - 60_000,
      });
    expect(unchanged.status).toBe(409);

    // 5. Invalid coordinates
    const invalid = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({ latitude: 999, longitude: 72.8777, accuracy: 20, timestamp: now.getTime() });
    expect(invalid.status).toBe(400);

    expect(violationsRepo.violationsByEventId.size).toBe(0);
    expect(sessionRepo.sessions.get(sessionId)?.violationCount).toBe(0);
    expect(sessionRepo.sessions.get(sessionId)?.status).toBe('LOCATION_UNVERIFIED');
  });

  it('deduplicates repeated violation events by eventId', async () => {
    const env = buildEnv();
    const sessionRepo = new InMemorySessionRepository();
    const violationsRepo = new InMemoryViolationsRepository();
    const now = new Date('2026-06-01T10:00:00.000Z');
    await seedSession(sessionRepo, now);

    const violationService = new AccessViolationService(violationsRepo, sessionRepo, env, logger);

    const first = await violationService.reportConfirmedOutsideMetro({
      sessionId,
      verifiedAt: now,
      reasonCode: 'OUTSIDE_APPROVED_AREA',
      eventId: 'dup-evt-100',
    });
    const duplicate = await violationService.reportConfirmedOutsideMetro({
      sessionId,
      verifiedAt: now,
      reasonCode: 'OUTSIDE_APPROVED_AREA',
      eventId: 'dup-evt-100',
    });

    expect(first.recorded).toBe(true);
    expect(first.duplicate).toBe(false);
    expect(first.violationCount).toBe(1);

    expect(duplicate.recorded).toBe(false);
    expect(duplicate.duplicate).toBe(true);
    expect(duplicate.violationCount).toBe(1);
    expect(violationsRepo.violationsByEventId.size).toBe(1);
  });

  it('allows 4 confirmed violations within the rolling window and suspends on the 5th for exact 24 hours', async () => {
    const env = buildEnv();
    const sessionRepo = new InMemorySessionRepository();
    const violationsRepo = new InMemoryViolationsRepository();
    const eventRepo = new InMemoryLocationEventRepository();
    let now = new Date('2026-06-01T10:00:00.000Z');
    await seedSession(sessionRepo, now);

    const app = createApp({
      env,
      logger,
      sessionRepository: sessionRepo,
      locationEventRepository: eventRepo,
      violationsRepository: violationsRepo,
      now: () => now,
    });

    // Strikes 1 through 4
    for (let strike = 1; strike <= 4; strike += 1) {
      now = new Date(now.getTime() + 10_000);
      const res = await request(app)
        .post('/api/access/verify-location')
        .set('Cookie', cookieHeader)
        .send({ ...outsideMetroCoords, timestamp: now.getTime() });

      expect(res.status).toBe(200);
      expect(res.body.data.violation.count).toBe(strike);
      expect(res.body.data.violation.remainingViolations).toBe(5 - strike);
      expect(sessionRepo.sessions.get(sessionId)?.status).toBe('LOCATION_UNVERIFIED');
      expect(violationsRepo.bansById.size).toBe(0);
    }

    // Strike 5 -> automatic 24h suspension
    now = new Date(now.getTime() + 10_000);
    const suspendTime = now;
    const fifth = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({ ...outsideMetroCoords, timestamp: now.getTime() });

    expect(fifth.status).toBe(403);
    expect(fifth.body.success).toBe(false);
    expect(fifth.body.error.code).toBe('ACCESS_SUSPENDED');
    expect(fifth.body.error.details.status).toBe('SUSPENDED');
    expect(fifth.body.error.details.reason).toBe('MAX_VIOLATIONS_REACHED');
    expect(fifth.body.error.details.remainingViolations).toBe(0);

    const expectedExpiresAt = new Date(suspendTime.getTime() + 24 * 3_600_000).toISOString();
    expect(fifth.body.error.details.expiresAt).toBe(expectedExpiresAt);
    expect(sessionRepo.sessions.get(sessionId)?.status).toBe('SUSPENDED');
    expect(violationsRepo.bansById.size).toBe(1);

    const ban = Array.from(violationsRepo.bansById.values())[0]!;
    expect(ban.expiresAt.getTime() - ban.startedAt.getTime()).toBe(24 * 3_600_000);
  });

  it('respects configurable rolling VIOLATION_WINDOW_HOURS and ignores violations outside window', async () => {
    const env = buildEnv({ VIOLATION_WINDOW_HOURS: '6' });
    const sessionRepo = new InMemorySessionRepository();
    const violationsRepo = new InMemoryViolationsRepository();
    const t0 = new Date('2026-06-01T00:00:00.000Z');
    await seedSession(sessionRepo, t0);

    const violationService = new AccessViolationService(violationsRepo, sessionRepo, env, logger);

    // Record 4 violations at t0
    for (let i = 1; i <= 4; i += 1) {
      const outcome = await violationService.reportConfirmedOutsideMetro({
        sessionId,
        verifiedAt: new Date(t0.getTime() + i * 1_000),
        reasonCode: 'OUTSIDE_APPROVED_AREA',
        eventId: `old-evt-${i}`,
      });
      expect(outcome.suspended).toBe(false);
    }

    // Advance 7 hours (outside 6h rolling window): count resets within window so another strike = count 1, NOT suspended!
    const tLater = new Date(t0.getTime() + 7 * 3_600_000);
    const laterOutcome = await violationService.reportConfirmedOutsideMetro({
      sessionId,
      verifiedAt: tLater,
      reasonCode: 'OUTSIDE_APPROVED_AREA',
      eventId: 'new-evt-1',
    });

    expect(laterOutcome.suspended).toBe(false);
    expect(laterOutcome.violationCount).toBe(1);
    expect(laterOutcome.remainingViolations).toBe(4);
    expect(laterOutcome.windowHours).toBe(6);
  });

  it('handles concurrent 5th strikes atomically with a single active ban record', async () => {
    const env = buildEnv();
    const sessionRepo = new InMemorySessionRepository();
    const violationsRepo = new InMemoryViolationsRepository();
    const now = new Date('2026-06-01T10:00:00.000Z');
    await seedSession(sessionRepo, now);

    const violationService = new AccessViolationService(violationsRepo, sessionRepo, env, logger);

    for (let i = 1; i <= 4; i += 1) {
      await violationService.reportConfirmedOutsideMetro({
        sessionId,
        verifiedAt: new Date(now.getTime() + i * 1_000),
        reasonCode: 'OUTSIDE_APPROVED_AREA',
        eventId: `conc-base-${i}`,
      });
    }

    const [a, b] = await Promise.all([
      violationService.reportConfirmedOutsideMetro({
        sessionId,
        verifiedAt: new Date(now.getTime() + 10_000),
        reasonCode: 'OUTSIDE_APPROVED_AREA',
        eventId: 'conc-5a',
      }),
      violationService.reportConfirmedOutsideMetro({
        sessionId,
        verifiedAt: new Date(now.getTime() + 10_001),
        reasonCode: 'OUTSIDE_APPROVED_AREA',
        eventId: 'conc-5b',
      }),
    ]);

    expect(a.suspended).toBe(true);
    expect(b.suspended).toBe(true);
    expect(violationsRepo.bansById.size).toBe(1);
  });

  it('blocks suspended sessions on restore, heartbeat, verify, protected routes, logout, and new session with cookie, while serving live suspension status', async () => {
    const env = buildEnv();
    const sessionRepo = new InMemorySessionRepository();
    const violationsRepo = new InMemoryViolationsRepository();
    const eventRepo = new InMemoryLocationEventRepository();
    let now = new Date('2026-06-01T10:00:00.000Z');
    await seedSession(sessionRepo, now);

    const banService = new AccessBanService(violationsRepo, sessionRepo, env, logger);
    const violationService = new AccessViolationService(
      violationsRepo,
      sessionRepo,
      env,
      logger,
      banService,
    );

    const app = createApp({
      env,
      logger,
      sessionRepository: sessionRepo,
      locationEventRepository: eventRepo,
      violationsRepository: violationsRepo,
      accessBanService: banService,
      accessViolationService: violationService,
      now: () => now,
    });

    // Attach a mock protected feature route guarded by sessionAuth + metroAccessGuard
    const protectedApp = express();
    protectedApp.use(
      '/api/ride-room',
      createSessionAuthMiddleware({
        env,
        repository: sessionRepo,
        banService,
        now: () => now,
      }),
      createMetroAccessGuard(),
      (_req, res) => res.json({ ok: true }),
    );
    protectedApp.use(createErrorMiddleware({ logger, isProduction: true }));

    for (let i = 1; i <= 5; i += 1) {
      now = new Date(now.getTime() + 1_000);
      await request(app)
        .post('/api/access/verify-location')
        .set('Cookie', cookieHeader)
        .send({ ...outsideMetroCoords, timestamp: now.getTime() });
    }

    now = new Date(now.getTime() + 60_000);

    const restore = await request(app).get('/api/sessions/me').set('Cookie', cookieHeader);
    expect(restore.status).toBe(403);
    expect(restore.body.error.code).toBe('SESSION_SUSPENDED');

    const heartbeat = await request(app)
      .post('/api/sessions/me/heartbeat')
      .set('Cookie', cookieHeader);
    expect(heartbeat.status).toBe(403);
    expect(heartbeat.body.error.code).toBe('SESSION_SUSPENDED');

    const verify = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({ ...insideMetroCoords, timestamp: now.getTime() + 5_000 });
    expect(verify.status).toBe(403);
    expect(verify.body.error.code).toBe('SESSION_SUSPENDED');

    const guarded = await request(protectedApp).get('/api/ride-room').set('Cookie', cookieHeader);
    expect(guarded.status).toBe(403);
    expect(guarded.body.error.code).toBe('SESSION_SUSPENDED');

    const logoutRes = await request(app)
      .post('/api/sessions/me/logout')
      .set('Cookie', cookieHeader);
    expect(logoutRes.status).toBe(403);
    expect(logoutRes.body.error.code).toBe('ACCESS_SUSPENDED');

    const newSessionWithSuspendedCookie = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookieHeader)
      .set('Idempotency-Key', 'idem-bypass-attempt-1')
      .send({ displayName: 'NewRider' });
    expect(newSessionWithSuspendedCookie.status).toBe(403);
    expect(newSessionWithSuspendedCookie.body.error.code).toBe('ACCESS_SUSPENDED');

    const statusRes = await request(app)
      .get('/api/sessions/me/suspension')
      .set('Cookie', cookieHeader);
    expect(statusRes.status).toBe(200);
    expect(statusRes.body.code).toBe('SUSPENSION_STATUS_RETRIEVED');
    expect(statusRes.body.data.suspended).toBe(true);
    expect(statusRes.body.data.status).toBe('ACTIVE');
    expect(statusRes.body.data.remainingMs).toBe(24 * 3_600_000 - 60_000);
    expect(JSON.stringify(statusRes.body)).not.toContain('sessionSecretHash');
    expect(JSON.stringify(statusRes.body)).not.toContain('associatedIdentityReference');
  });

  it('never bans unrelated passengers on shared IP and derives non-reversible HMAC identity references', async () => {
    const env = buildEnv();
    const rawIp = '203.0.113.45';
    const ref1 = deriveSupportingIdentityReference(rawIp, env.IP_HMAC_SECRET);
    const ref2 = deriveSupportingIdentityReference(rawIp, env.IP_HMAC_SECRET);

    expect(ref1).toBeTruthy();
    expect(ref1).toBe(ref2);
    expect(ref1).not.toContain(rawIp);

    const sessionRepo = new InMemorySessionRepository();
    const violationsRepo = new InMemoryViolationsRepository();
    const eventRepo = new InMemoryLocationEventRepository();
    const now = new Date('2026-06-01T10:00:00.000Z');
    await seedSession(sessionRepo, now);

    const app = createApp({
      env,
      logger,
      sessionRepository: sessionRepo,
      locationEventRepository: eventRepo,
      violationsRepository: violationsRepo,
      now: () => now,
    });

    // Suspend first passenger from same client host
    for (let i = 1; i <= 5; i += 1) {
      await request(app)
        .post('/api/access/verify-location')
        .set('Cookie', cookieHeader)
        .send({ ...outsideMetroCoords, timestamp: now.getTime() + i * 1_000 });
    }

    // Unrelated clean passenger sharing NAT/WiFi without suspended cookie is NOT blocked
    const secondPassenger = await request(app)
      .post('/api/sessions')
      .set('Idempotency-Key', 'idem-shared-wifi-2')
      .send({ displayName: 'SecondRider' });

    expect(secondPassenger.status).toBe(201);
    expect(secondPassenger.body.data.status).toBe('LOCATION_CHECK_PENDING');
  });

  it('allows access again after suspension expires, preserves violation history, and never auto-marks ACTIVE', async () => {
    const env = buildEnv();
    const sessionRepo = new InMemorySessionRepository();
    const violationsRepo = new InMemoryViolationsRepository();
    const eventRepo = new InMemoryLocationEventRepository();
    let now = new Date('2026-06-01T10:00:00.000Z');
    await seedSession(sessionRepo, now);

    const app = createApp({
      env,
      logger,
      sessionRepository: sessionRepo,
      locationEventRepository: eventRepo,
      violationsRepository: violationsRepo,
      now: () => now,
    });

    for (let i = 1; i <= 5; i += 1) {
      now = new Date(now.getTime() + 1_000);
      await request(app)
        .post('/api/access/verify-location')
        .set('Cookie', cookieHeader)
        .send({ ...outsideMetroCoords, timestamp: now.getTime() });
    }

    // Advance clock past 24 hours suspension duration
    now = new Date(now.getTime() + 24 * 3_600_000 + 1_000);

    const statusAfterExpiry = await request(app)
      .get('/api/sessions/me/suspension')
      .set('Cookie', cookieHeader);
    expect(statusAfterExpiry.status).toBe(200);
    expect(statusAfterExpiry.body.data.suspended).toBe(false);
    expect(statusAfterExpiry.body.data.status).toBe('EXPIRED');
    expect(statusAfterExpiry.body.data.remainingMs).toBe(0);

    // Session transitioned to LOCATION_UNVERIFIED (NOT ACTIVE!) requiring fresh GPS check
    const restoreAfterExpiry = await request(app)
      .get('/api/sessions/me')
      .set('Cookie', cookieHeader);
    expect(restoreAfterExpiry.status).toBe(200);
    expect(restoreAfterExpiry.body.data.status).toBe('LOCATION_UNVERIFIED');

    // Fresh entry allowed cleanly even with old cookie
    const freshEntry = await request(app)
      .post('/api/sessions')
      .set('Cookie', cookieHeader)
      .set('Idempotency-Key', 'idem-after-expiry-1')
      .send({ displayName: 'ReturnedRider' });
    expect(freshEntry.status).toBe(201);
    expect(freshEntry.body.data.status).toBe('LOCATION_CHECK_PENDING');

    // Historical violation records remain preserved after suspension expiry
    expect(violationsRepo.violationsByEventId.size).toBe(5);
  });

  it('enforces admin authorization and supports ban inspection and revocation', async () => {
    const sessionRepo = new InMemorySessionRepository();
    const violationsRepo = new InMemoryViolationsRepository();
    const eventRepo = new InMemoryLocationEventRepository();
    let now = new Date('2026-06-01T10:00:00.000Z');
    await seedSession(sessionRepo, now);

    // 1. Fail-closed when ADMIN_API_TOKEN is unconfigured
    const unconfiguredApp = createApp({
      env: buildEnv({ ADMIN_API_TOKEN: '' }),
      logger,
      sessionRepository: sessionRepo,
      locationEventRepository: eventRepo,
      violationsRepository: violationsRepo,
      now: () => now,
    });
    const noConfigRes = await request(unconfiguredApp).get('/api/admin/access-bans');
    expect(noConfigRes.status).toBe(503);
    expect(noConfigRes.body.error.code).toBe('ADMIN_AUTH_NOT_CONFIGURED');

    // 2. Authorized admin app
    const env = buildEnv();
    const app = createApp({
      env,
      logger,
      sessionRepository: sessionRepo,
      locationEventRepository: eventRepo,
      violationsRepository: violationsRepo,
      now: () => now,
    });

    for (let i = 1; i <= 5; i += 1) {
      now = new Date(now.getTime() + 1_000);
      await request(app)
        .post('/api/access/verify-location')
        .set('Cookie', cookieHeader)
        .send({ ...outsideMetroCoords, timestamp: now.getTime() });
    }

    // Anonymous passenger cookie / missing token / wrong token rejected
    const missingAuth = await request(app)
      .get('/api/admin/access-bans')
      .set('Cookie', cookieHeader);
    expect(missingAuth.status).toBe(401);

    const wrongToken = await request(app)
      .get('/api/admin/access-bans')
      .set('Authorization', 'Bearer wrong-token-0123456789');
    expect(wrongToken.status).toBe(403);

    // Valid admin token lists active bans & violation history cleanly
    const listBans = await request(app)
      .get('/api/admin/access-bans')
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`);
    expect(listBans.status).toBe(200);
    expect(listBans.body.data.total).toBe(1);
    const banId = listBans.body.data.items[0].banId as string;
    expect(JSON.stringify(listBans.body)).not.toContain('associatedIdentityReference');

    const listViolations = await request(app)
      .get(`/api/admin/access-violations?sessionId=${sessionId}`)
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`);
    expect(listViolations.status).toBe(200);
    expect(listViolations.body.data.total).toBe(5);

    const banDetails = await request(app)
      .get(`/api/admin/access-bans/${banId}`)
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`);
    expect(banDetails.status).toBe(200);
    expect(banDetails.body.data.ban.banId).toBe(banId);
    expect(banDetails.body.data.violations.total).toBe(5);

    const notFound = await request(app)
      .get('/api/admin/access-bans/00000000-0000-4000-8000-000000000000')
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`);
    expect(notFound.status).toBe(404);

    // Revoke active ban -> clears session suspension to LOCATION_UNVERIFIED (not ACTIVE!)
    const revokeRes = await request(app)
      .post(`/api/admin/access-bans/${banId}/revoke`)
      .set('Authorization', `Bearer ${ADMIN_TOKEN}`)
      .set('X-Admin-Actor', 'ops-reviewer-1')
      .send({ reason: 'False positive confirmed by support review' });

    expect(revokeRes.status).toBe(200);
    expect(revokeRes.body.data.status).toBe('REVOKED');
    expect(revokeRes.body.data.revokedByAdminId).toBe('ops-reviewer-1');
    expect(sessionRepo.sessions.get(sessionId)?.status).toBe('LOCATION_UNVERIFIED');

    // Passenger can now re-verify Metro location normally
    now = new Date(now.getTime() + 5_000);
    const verifyAfterRevoke = await request(app)
      .post('/api/access/verify-location')
      .set('Cookie', cookieHeader)
      .send({ ...insideMetroCoords, timestamp: now.getTime() });
    expect(verifyAfterRevoke.status).toBe(200);
    expect(verifyAfterRevoke.body.data.verified).toBe(true);
    expect(verifyAfterRevoke.body.data.sessionStatus).toBe('ACTIVE');
  });

  it('handles database failure during violation check and suspension queries safely with 503', async () => {
    const env = buildEnv();
    const sessionRepo = new InMemorySessionRepository();
    const now = new Date('2026-06-01T10:00:00.000Z');
    await seedSession(sessionRepo, now);

    const failingViolationsRepo = {
      ...new InMemoryViolationsRepository(),
      findActiveBanBySessionId: vi
        .fn()
        .mockRejectedValue(
          AppError.serviceUnavailable('Database unavailable', 'DATABASE_UNAVAILABLE'),
        ),
      findLatestBanBySessionId: vi
        .fn()
        .mockRejectedValue(
          AppError.serviceUnavailable('Database unavailable', 'DATABASE_UNAVAILABLE'),
        ),
      recordViolationIfNew: vi
        .fn()
        .mockRejectedValue(
          AppError.serviceUnavailable('Database unavailable', 'DATABASE_UNAVAILABLE'),
        ),
    } as unknown as InMemoryViolationsRepository;

    const app = createApp({
      env,
      logger,
      sessionRepository: sessionRepo,
      locationEventRepository: new InMemoryLocationEventRepository(),
      violationsRepository: failingViolationsRepo,
      now: () => now,
    });

    const suspensionCheck = await request(app)
      .get('/api/sessions/me/suspension')
      .set('Cookie', cookieHeader);
    expect(suspensionCheck.status).toBe(503);
    expect(suspensionCheck.body.error.code).toBe('DATABASE_UNAVAILABLE');
  });
});
