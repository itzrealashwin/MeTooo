import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { createErrorMiddleware } from '../src/middleware/error.middleware.js';
import { requestIdMiddleware } from '../src/middleware/request-id.middleware.js';
import {
  createMetroAccessGuard,
  createSessionAuthMiddleware,
} from '../src/middleware/session-auth.middleware.js';
import { hashSessionSecret } from '../src/modules/sessions/session-crypto.js';
import { SessionRevocationService } from '../src/modules/sessions/session-revocation.service.js';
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
});

const logger = createLogger({ level: 'silent', nodeEnv: 'test' });

function extractCookieToken(setCookie: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const match = list.find((h) => h.startsWith(`${name}=`));
  if (!match) {
    throw new Error(`Missing Set-Cookie for ${name}`);
  }
  return decodeURIComponent(match.split(';')[0]!.slice(`${name}=`.length));
}

describe('Submodule 1C: Session lifecycle, heartbeat, logout, and guards', () => {
  it('restores a valid session via GET /api/sessions/me without exposing secrets', async () => {
    const repository = new InMemorySessionRepository();
    const app = createApp({ env: testEnv, logger, sessionRepository: repository });

    const createRes = await request(app)
      .post('/api/sessions')
      .set('Idempotency-Key', 'idem-restore-0001')
      .send({ displayName: 'MetroExplorer' });
    const cookieToken = extractCookieToken(createRes.headers['set-cookie'], 'metooo_sid');

    const restoreRes = await request(app)
      .get('/api/sessions/me')
      .set('Cookie', `metooo_sid=${cookieToken}`);

    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.success).toBe(true);
    expect(restoreRes.body.code).toBe('SESSION_RESTORED');
    expect(restoreRes.body.data).toMatchObject({
      sessionId: createRes.body.data.sessionId,
      displayName: 'MetroExplorer',
      status: 'LOCATION_CHECK_PENDING',
    });
    expect(restoreRes.body.data.sessionSecretHash).toBeUndefined();
    expect(restoreRes.body.data.sessionSecret).toBeUndefined();
  });

  it('rejects missing, invalid, expired, revoked, and suspended cookies on GET /api/sessions/me', async () => {
    const repository = new InMemorySessionRepository();
    let currentTime = new Date('2026-06-01T10:00:00.000Z');
    const app = createApp({
      env: testEnv,
      logger,
      sessionRepository: repository,
      now: () => currentTime,
    });

    const missing = await request(app).get('/api/sessions/me');
    expect(missing.status).toBe(401);
    expect(missing.body.error.code).toBe('SESSION_MISSING');

    const invalid = await request(app).get('/api/sessions/me').set('Cookie', 'metooo_sid=bad.tok');
    expect(invalid.status).toBe(401);
    expect(invalid.body.error.code).toBe('SESSION_INVALID');

    const secret = 'strong-lifecycle-secret-for-testing-purposes-12345';
    const sessionId = 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee';
    await repository.createPassengerSession({
      sessionId,
      sessionSecretHash: hashSessionSecret(secret, testEnv.SESSION_HASH_SECRET),
      displayName: 'TestRider',
      normalizedDisplayName: 'testrider',
      status: 'LOCATION_CHECK_PENDING',
      createdAt: new Date('2026-06-01T09:00:00.000Z'),
      lastActivityAt: new Date('2026-06-01T09:00:00.000Z'),
      expiresAt: new Date('2026-06-01T10:30:00.000Z'),
    });
    const cookieHeader = `metooo_sid=${formatSessionCookieToken(sessionId, secret)}`;

    // Expired
    currentTime = new Date('2026-06-01T11:00:00.000Z');
    const expired = await request(app).get('/api/sessions/me').set('Cookie', cookieHeader);
    expect(expired.status).toBe(401);
    expect(expired.body.error.code).toBe('SESSION_EXPIRED');
    expect(repository.sessions.get(sessionId)?.status).toBe('EXPIRED');

    // Revoked
    const stored = repository.sessions.get(sessionId)!;
    stored.expiresAt = new Date('2026-06-01T14:00:00.000Z');
    stored.status = 'ACCESS_REVOKED';
    stored.revokedAt = new Date('2026-06-01T10:10:00.000Z');
    const revoked = await request(app).get('/api/sessions/me').set('Cookie', cookieHeader);
    expect(revoked.status).toBe(401);
    expect(revoked.body.error.code).toBe('SESSION_REVOKED');

    // Suspended
    stored.status = 'SUSPENDED';
    stored.revokedAt = null;
    stored.suspendedUntil = new Date('2026-06-01T15:00:00.000Z');
    const suspended = await request(app).get('/api/sessions/me').set('Cookie', cookieHeader);
    expect(suspended.status).toBe(403);
    expect(suspended.body.error.code).toBe('SESSION_SUSPENDED');
  });

  it('records heartbeat activity without extending expiresAt or activating unverified sessions', async () => {
    const repository = new InMemorySessionRepository();
    let currentTime = new Date('2026-06-01T10:00:00.000Z');
    const app = createApp({
      env: testEnv,
      logger,
      sessionRepository: repository,
      now: () => currentTime,
    });

    const secret = 'heartbeat-secret-value-with-high-entropy-0123456789';
    const sessionId = '11111111-1111-4111-8111-111111111111';
    const initialExpiresAt = new Date('2026-06-01T14:00:00.000Z');

    await repository.createPassengerSession({
      sessionId,
      sessionSecretHash: hashSessionSecret(secret, testEnv.SESSION_HASH_SECRET),
      displayName: 'Aarav',
      normalizedDisplayName: 'aarav',
      status: 'LOCATION_CHECK_PENDING',
      createdAt: currentTime,
      lastActivityAt: currentTime,
      expiresAt: initialExpiresAt,
    });

    currentTime = new Date('2026-06-01T10:20:00.000Z');
    const res = await request(app)
      .post('/api/sessions/me/heartbeat')
      .set('Cookie', `metooo_sid=${formatSessionCookieToken(sessionId, secret)}`);

    expect(res.status).toBe(200);
    expect(res.body.code).toBe('HEARTBEAT_SUCCESS');
    expect(res.body.data.status).toBe('LOCATION_CHECK_PENDING');
    expect(res.body.data.expiresAt).toBe(initialExpiresAt.toISOString());
    expect(res.body.data.lastActivityAt).toBe(currentTime.toISOString());
    expect(res.body.data.serverTime).toBeTruthy();

    const stored = repository.sessions.get(sessionId)!;
    expect(stored.lastActivityAt.toISOString()).toBe(currentTime.toISOString());
    expect(stored.expiresAt.toISOString()).toBe(initialExpiresAt.toISOString());
    expect(stored.status).toBe('LOCATION_CHECK_PENDING');
  });

  it('revokes session on logout, makes repeated logout idempotent, and blocks subsequent calls', async () => {
    const repository = new InMemorySessionRepository();
    const app = createApp({ env: testEnv, logger, sessionRepository: repository });

    const createRes = await request(app)
      .post('/api/sessions')
      .set('Idempotency-Key', 'idem-logout-0001')
      .send({ displayName: 'Priya' });
    const cookieToken = extractCookieToken(createRes.headers['set-cookie'], 'metooo_sid');
    const sessionId = createRes.body.data.sessionId as string;

    const logout1 = await request(app)
      .post('/api/sessions/me/logout')
      .set('Cookie', `metooo_sid=${cookieToken}`);

    expect(logout1.status).toBe(200);
    expect(logout1.body.code).toBe('LOGOUT_SUCCESS');
    expect(logout1.headers['set-cookie']?.[0]).toContain('metooo_sid=;');

    const stored = repository.sessions.get(sessionId)!;
    expect(stored.status).toBe('ACCESS_REVOKED');
    expect(stored.revokedAt).not.toBeNull();
    expect(stored.revocationReason).toBe('PASSENGER_LOGOUT');

    // Repeated logout with same or missing cookie remains safe and does not recreate sessions
    const logout2 = await request(app)
      .post('/api/sessions/me/logout')
      .set('Cookie', `metooo_sid=${cookieToken}`);
    expect(logout2.status).toBe(200);
    expect(logout2.body.code).toBe('LOGOUT_SUCCESS');
    expect(repository.sessions.size).toBe(1);

    // Revoked session cannot restore or heartbeat
    const restoreAfter = await request(app)
      .get('/api/sessions/me')
      .set('Cookie', `metooo_sid=${cookieToken}`);
    expect(restoreAfter.status).toBe(401);
    expect(restoreAfter.body.error.code).toBe('SESSION_REVOKED');
  });

  it('prevents unverified or revoked sessions from accessing protected passenger routes', async () => {
    const repository = new InMemorySessionRepository();
    const revocationService = new SessionRevocationService(repository, logger);
    const app = express();
    app.use(requestIdMiddleware);

    const requireSession = createSessionAuthMiddleware({ env: testEnv, repository });
    const requireMetroAccess = createMetroAccessGuard();

    app.get('/protected-feature', requireSession, requireMetroAccess, (req, res) => {
      res.status(200).json({ ok: true, sessionId: req.passengerSession?.sessionId });
    });
    app.use(createErrorMiddleware({ logger, isProduction: true }));

    const secret = 'guard-secret-value-with-high-entropy-0123456789abcdef';
    const sessionId = '22222222-2222-4222-8222-222222222222';
    const now = new Date();
    await repository.createPassengerSession({
      sessionId,
      sessionSecretHash: hashSessionSecret(secret, testEnv.SESSION_HASH_SECRET),
      displayName: 'Kiran',
      normalizedDisplayName: 'kiran',
      status: 'LOCATION_CHECK_PENDING',
      createdAt: now,
      lastActivityAt: now,
      expiresAt: new Date(now.getTime() + 3_600_000),
    });
    const cookieHeader = `metooo_sid=${formatSessionCookieToken(sessionId, secret)}`;

    const pendingRes = await request(app).get('/protected-feature').set('Cookie', cookieHeader);
    expect(pendingRes.status).toBe(403);
    expect(pendingRes.body.error.code).toBe('ACCESS_VERIFICATION_REQUIRED');

    repository.sessions.get(sessionId)!.status = 'ACTIVE';
    const activeRes = await request(app).get('/protected-feature').set('Cookie', cookieHeader);
    expect(activeRes.status).toBe(200);
    expect(activeRes.body.ok).toBe(true);

    await revocationService.revokeSession(sessionId, 'VIOLATION_THRESHOLD_EXCEEDED');
    const revokedRes = await request(app).get('/protected-feature').set('Cookie', cookieHeader);
    expect(revokedRes.status).toBe(401);
    expect(revokedRes.body.error.code).toBe('SESSION_REVOKED');
  });

  it('handles concurrent heartbeat and logout safely without reactivating revoked session', async () => {
    const repository = new InMemorySessionRepository();
    const app = createApp({ env: testEnv, logger, sessionRepository: repository });

    const createRes = await request(app)
      .post('/api/sessions')
      .set('Idempotency-Key', 'idem-race-0001')
      .send({ displayName: 'RaceTester' });
    const cookieToken = extractCookieToken(createRes.headers['set-cookie'], 'metooo_sid');
    const sessionId = createRes.body.data.sessionId as string;

    const [hbRes, logoutRes] = await Promise.all([
      request(app).post('/api/sessions/me/heartbeat').set('Cookie', `metooo_sid=${cookieToken}`),
      request(app).post('/api/sessions/me/logout').set('Cookie', `metooo_sid=${cookieToken}`),
    ]);

    expect(logoutRes.status).toBe(200);
    expect([200, 401]).toContain(hbRes.status);
    expect(repository.sessions.get(sessionId)?.status).toBe('ACCESS_REVOKED');

    const subsequentHb = await request(app)
      .post('/api/sessions/me/heartbeat')
      .set('Cookie', `metooo_sid=${cookieToken}`);
    expect(subsequentHb.status).toBe(401);
    expect(subsequentHb.body.error.code).toBe('SESSION_REVOKED');
  });

  it('returns 503 when database connectivity fails during session restoration', async () => {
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
      .get('/api/sessions/me')
      .set(
        'Cookie',
        'metooo_sid=11111111-1111-4111-8111-111111111111.secret-with-at-least-32-characters-long',
      );

    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('DATABASE_UNAVAILABLE');
  });
});
