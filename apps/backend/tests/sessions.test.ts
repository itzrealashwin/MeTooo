import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { verifySessionSecret } from '../src/modules/sessions/session-crypto.js';
import { parseSessionCookieToken } from '../src/shared/utils/cookies.js';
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
  IDEMPOTENCY_RETENTION: '86400000',
});

const logger = createLogger({ level: 'silent', nodeEnv: 'test' });

function extractCookieValue(setCookieHeaders: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : setCookieHeaders
      ? [setCookieHeaders]
      : [];

  const target = list.find((header) => header.startsWith(`${name}=`));
  if (!target) {
    throw new Error(`Expected Set-Cookie header for ${name}`);
  }
  return target;
}

describe('POST /api/sessions (Anonymous Session Creation)', () => {
  it('creates an anonymous session, sets HttpOnly cookie with expiry, and hides raw secret', async () => {
    const repository = new InMemorySessionRepository();
    const app = createApp({ env: testEnv, logger, sessionRepository: repository });

    const response = await request(app)
      .post('/api/sessions')
      .set('Idempotency-Key', 'idem-key-create-0001')
      .send({ displayName: '  MetroExplorer  ' });

    expect(response.status).toBe(201);
    expect(response.body.success).toBe(true);
    expect(response.body.code).toBe('SESSION_CREATED');
    expect(response.body.data).toMatchObject({
      displayName: 'MetroExplorer',
      status: 'LOCATION_CHECK_PENDING',
    });
    expect(response.body.data.sessionId).toBeTruthy();
    expect(response.body.data.sessionSecret).toBeUndefined();
    expect(response.body.data.sessionSecretHash).toBeUndefined();

    // Check cookie attributes
    const setCookieHeader = extractCookieValue(response.headers['set-cookie'], 'metooo_sid');
    expect(setCookieHeader).toContain('HttpOnly');
    expect(setCookieHeader).toContain('Path=/');
    expect(setCookieHeader).toContain('SameSite=Lax');
    expect(setCookieHeader).toContain('Max-Age=3600');
    expect(setCookieHeader).not.toContain('Secure');

    // Parse cookie value and verify stored hash matches secret while raw secret is NOT stored
    const rawCookieToken = decodeURIComponent(
      setCookieHeader.split(';')[0]!.slice('metooo_sid='.length),
    );
    const parsedToken = parseSessionCookieToken(rawCookieToken);
    expect(parsedToken).not.toBeNull();
    expect(parsedToken?.sessionId).toBe(response.body.data.sessionId);
    expect(parsedToken?.sessionSecret.length).toBeGreaterThanOrEqual(40);

    const stored = await repository.findSessionBySessionId(response.body.data.sessionId);
    expect(stored).not.toBeNull();
    expect(stored?.status).toBe('LOCATION_CHECK_PENDING');
    expect(stored?.normalizedDisplayName).toBe('metroexplorer');
    expect(stored?.sessionSecretHash).not.toBe(parsedToken?.sessionSecret);
    expect(JSON.stringify(stored)).not.toContain(parsedToken?.sessionSecret);
    expect(
      verifySessionSecret(
        parsedToken!.sessionSecret,
        stored!.sessionSecretHash,
        testEnv.SESSION_HASH_SECRET,
      ),
    ).toBe(true);
  });

  it('generates unique session IDs and unique cryptographic secrets per session', async () => {
    const repository = new InMemorySessionRepository();
    const app = createApp({ env: testEnv, logger, sessionRepository: repository });

    const first = await request(app)
      .post('/api/sessions')
      .set('Idempotency-Key', 'idem-unique-key-1')
      .send({ displayName: 'Aarav' });

    const second = await request(app)
      .post('/api/sessions')
      .set('Idempotency-Key', 'idem-unique-key-2')
      .send({ displayName: 'Aarav' });

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(first.body.data.sessionId).not.toBe(second.body.data.sessionId);

    const cookie1 = extractCookieValue(first.headers['set-cookie'], 'metooo_sid');
    const cookie2 = extractCookieValue(second.headers['set-cookie'], 'metooo_sid');
    expect(cookie1.split(';')[0]).not.toBe(cookie2.split(';')[0]);
  });

  it('does not create duplicate sessions when reusing the same Idempotency-Key', async () => {
    const repository = new InMemorySessionRepository();
    const app = createApp({ env: testEnv, logger, sessionRepository: repository });

    const first = await request(app)
      .post('/api/sessions')
      .set('Idempotency-Key', 'idem-retry-key-123')
      .send({ displayName: 'Priya' });

    const retry = await request(app)
      .post('/api/sessions')
      .set('Idempotency-Key', 'idem-retry-key-123')
      .send({ displayName: 'Priya' });

    expect(first.status).toBe(201);
    expect(retry.status).toBe(200);
    expect(retry.body.data.sessionId).toBe(first.body.data.sessionId);
    expect(repository.sessions.size).toBe(1);
  });

  it('rejects reusing the same Idempotency-Key with a different display name', async () => {
    const repository = new InMemorySessionRepository();
    const app = createApp({ env: testEnv, logger, sessionRepository: repository });

    const first = await request(app)
      .post('/api/sessions')
      .set('Idempotency-Key', 'idem-conflict-key-1')
      .send({ displayName: 'Priya' });
    expect(first.status).toBe(201);

    const conflict = await request(app)
      .post('/api/sessions')
      .set('Idempotency-Key', 'idem-conflict-key-1')
      .send({ displayName: 'Rohan' });

    expect(conflict.status).toBe(409);
    expect(conflict.body.success).toBe(false);
    expect(conflict.body.error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
    expect(repository.sessions.size).toBe(1);
  });

  it('prevents duplicate sessions under concurrent identical requests', async () => {
    const repository = new InMemorySessionRepository();
    const app = createApp({ env: testEnv, logger, sessionRepository: repository });

    const [resA, resB] = await Promise.all([
      request(app)
        .post('/api/sessions')
        .set('Idempotency-Key', 'idem-concurrent-999')
        .send({ displayName: 'Kiran' }),
      request(app)
        .post('/api/sessions')
        .set('Idempotency-Key', 'idem-concurrent-999')
        .send({ displayName: 'Kiran' }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([200, 201]);
    expect(resA.body.data.sessionId).toBe(resB.body.data.sessionId);
    expect(repository.sessions.size).toBe(1);
  });

  it('rejects invalid display names and missing Idempotency-Key', async () => {
    const repository = new InMemorySessionRepository();
    const app = createApp({ env: testEnv, logger, sessionRepository: repository });

    const missingKey = await request(app).post('/api/sessions').send({ displayName: 'MetroRider' });
    expect(missingKey.status).toBe(400);
    expect(missingKey.body.error.code).toBe('IDEMPOTENCY_KEY_MISSING');

    const badName = await request(app)
      .post('/api/sessions')
      .set('Idempotency-Key', 'idem-bad-name-01')
      .send({ displayName: 'Admin' });
    expect(badName.status).toBe(400);
    expect(badName.body.error.code).toBe('DISPLAY_NAME_PROHIBITED_TERM');
    expect(repository.sessions.size).toBe(0);
  });

  it('supports /api/v1/sessions as well and sets Secure cookie when SESSION_COOKIE_SECURE=true', async () => {
    const prodLikeEnv = parseEnv({
      NODE_ENV: 'production',
      PORT: '4000',
      API_PREFIX: '/api/v1',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/metooo_prod',
      CORS_ORIGIN: 'https://metooo.app',
      LOG_LEVEL: 'silent',
      SESSION_COOKIE_SECURE: 'true',
      SESSION_HASH_SECRET: 'production-super-strong-secret-key-0123456789',
    });

    const repository = new InMemorySessionRepository();
    const app = createApp({ env: prodLikeEnv, logger, sessionRepository: repository });

    const response = await request(app)
      .post('/api/v1/sessions')
      .set('Idempotency-Key', 'idem-prod-cookie-01')
      .send({ displayName: 'Ananya' });

    expect(response.status).toBe(201);
    const setCookieHeader = extractCookieValue(response.headers['set-cookie'], 'metooo_sid');
    expect(setCookieHeader).toContain('HttpOnly');
    expect(setCookieHeader).toContain('Secure');
  });
});
