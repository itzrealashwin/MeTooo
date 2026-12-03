import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { createErrorMiddleware } from '../src/middleware/error.middleware.js';
import { requestIdMiddleware } from '../src/middleware/request-id.middleware.js';
import { createSessionAuthMiddleware } from '../src/middleware/session-auth.middleware.js';
import { hashSessionSecret } from '../src/modules/sessions/session-crypto.js';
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
  SESSION_HASH_SECRET: 'test-session-hash-secret-at-least-32-chars',
});

const logger = createLogger({ level: 'silent', nodeEnv: 'test' });

function createProtectedTestApp(repository: InMemorySessionRepository, nowDate = new Date()) {
  const app = express();
  app.use(requestIdMiddleware);
  app.use(express.json());

  const requireSession = createSessionAuthMiddleware({
    env: testEnv,
    repository,
    now: () => nowDate,
  });

  app.get('/protected', requireSession, (req, res) => {
    res.status(200).json({
      success: true,
      session: req.passengerSession,
    });
  });

  app.post('/protected', requireSession, (req, res) => {
    res.status(200).json({
      success: true,
      session: req.passengerSession,
    });
  });

  app.use(createErrorMiddleware({ logger, isProduction: true }));
  return app;
}

describe('Session authentication middleware', () => {
  const validSecret = 'a-cryptographically-strong-test-secret-with-high-entropy';
  const validSessionId = '11111111-2222-4333-8444-555555555555';

  async function seedSession(
    repository: InMemorySessionRepository,
    overrides?: Partial<{
      status: 'LOCATION_CHECK_PENDING' | 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
      expiresAt: Date;
      revokedAt: Date | null;
      suspendedUntil: Date | null;
    }>,
  ) {
    const now = new Date('2026-06-01T10:00:00.000Z');
    await repository.createPassengerSession({
      sessionId: validSessionId,
      sessionSecretHash: hashSessionSecret(validSecret, testEnv.SESSION_HASH_SECRET),
      displayName: 'MetroPassenger',
      normalizedDisplayName: 'metropassenger',
      status: overrides?.status ?? 'LOCATION_CHECK_PENDING',
      createdAt: now,
      lastActivityAt: now,
      expiresAt: overrides?.expiresAt ?? new Date('2026-06-01T14:00:00.000Z'),
    });

    const stored = repository.sessions.get(validSessionId);
    if (stored && overrides) {
      if (overrides.revokedAt !== undefined) {
        stored.revokedAt = overrides.revokedAt;
      }
      if (overrides.suspendedUntil !== undefined) {
        stored.suspendedUntil = overrides.suspendedUntil;
      }
    }
  }

  it('rejects missing cookie even when sessionId is supplied in body or query', async () => {
    const repository = new InMemorySessionRepository();
    await seedSession(repository);
    const app = createProtectedTestApp(repository, new Date('2026-06-01T11:00:00.000Z'));

    const response = await request(app)
      .post(`/protected?sessionId=${validSessionId}`)
      .send({ sessionId: validSessionId });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('SESSION_MISSING');
  });

  it('rejects malformed or wrong-secret cookies', async () => {
    const repository = new InMemorySessionRepository();
    await seedSession(repository);
    const app = createProtectedTestApp(repository, new Date('2026-06-01T11:00:00.000Z'));

    const malformed = await request(app)
      .get('/protected')
      .set('Cookie', 'metooo_sid=not-a-valid-token');
    expect(malformed.status).toBe(401);
    expect(malformed.body.error.code).toBe('SESSION_INVALID');

    const wrongSecret = await request(app)
      .get('/protected')
      .set(
        'Cookie',
        `metooo_sid=${formatSessionCookieToken(validSessionId, 'wrong-secret-0123456789abcdef0123456789abcdef')}`,
      );
    expect(wrongSecret.status).toBe(401);
    expect(wrongSecret.body.error.code).toBe('SESSION_INVALID');
  });

  it('rejects expired sessions explicitly even before TTL cleanup runs', async () => {
    const repository = new InMemorySessionRepository();
    await seedSession(repository, {
      expiresAt: new Date('2026-06-01T10:30:00.000Z'),
    });
    const app = createProtectedTestApp(repository, new Date('2026-06-01T11:00:00.000Z'));

    const response = await request(app)
      .get('/protected')
      .set('Cookie', `metooo_sid=${formatSessionCookieToken(validSessionId, validSecret)}`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('SESSION_EXPIRED');
  });

  it('rejects revoked sessions', async () => {
    const repository = new InMemorySessionRepository();
    await seedSession(repository, {
      status: 'REVOKED',
      revokedAt: new Date('2026-06-01T10:15:00.000Z'),
    });
    const app = createProtectedTestApp(repository, new Date('2026-06-01T11:00:00.000Z'));

    const response = await request(app)
      .get('/protected')
      .set('Cookie', `metooo_sid=${formatSessionCookieToken(validSessionId, validSecret)}`);

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe('SESSION_REVOKED');
  });

  it('rejects suspended sessions', async () => {
    const repository = new InMemorySessionRepository();
    await seedSession(repository, {
      status: 'SUSPENDED',
      suspendedUntil: new Date('2026-06-02T10:00:00.000Z'),
    });
    const app = createProtectedTestApp(repository, new Date('2026-06-01T11:00:00.000Z'));

    const response = await request(app)
      .get('/protected')
      .set('Cookie', `metooo_sid=${formatSessionCookieToken(validSessionId, validSecret)}`);

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('SESSION_SUSPENDED');
  });

  it('authenticates valid LOCATION_CHECK_PENDING session and attaches sanitized context', async () => {
    const repository = new InMemorySessionRepository();
    await seedSession(repository);
    const checkTime = new Date('2026-06-01T11:00:00.000Z');
    const app = createProtectedTestApp(repository, checkTime);

    const response = await request(app)
      .get('/protected')
      .set('Cookie', `metooo_sid=${formatSessionCookieToken(validSessionId, validSecret)}`);

    expect(response.status).toBe(200);
    expect(response.body.session.sessionId).toBe(validSessionId);
    expect(response.body.session.displayName).toBe('MetroPassenger');
    expect(response.body.session.status).toBe('LOCATION_CHECK_PENDING');
    expect(response.body.session.sessionSecretHash).toBeUndefined();

    const stored = await repository.findSessionBySessionId(validSessionId);
    expect(stored?.lastActivityAt.toISOString()).toBe(checkTime.toISOString());
  });
});
