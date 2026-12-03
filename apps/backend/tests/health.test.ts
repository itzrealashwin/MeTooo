import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';

const testEnv = parseEnv({
  NODE_ENV: 'test',
  PORT: '4000',
  API_PREFIX: '/api/v1',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/metooo_test',
  CORS_ORIGIN: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
});

const logger = createLogger({ level: 'silent', nodeEnv: 'test' });

describe('Health and routing endpoints', () => {
  it('GET /api/v1/health/live returns 200 without database dependency', async () => {
    const app = createApp({
      env: testEnv,
      logger,
      checkDb: async () => ({
        connected: false,
        readyState: 0,
        readyStateLabel: 'disconnected',
      }),
    });

    const response = await request(app).get('/api/v1/health/live');

    expect(response.status).toBe(200);
    expect(response.headers['x-request-id']).toBeTruthy();
    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe('ok');
    expect(response.body.data.service).toBe('metooo-backend');
    expect(response.body.meta.requestId).toBe(response.headers['x-request-id']);
  });

  it('GET /api/v1/health/ready returns 200 when MongoDB check succeeds', async () => {
    const app = createApp({
      env: testEnv,
      logger,
      checkDb: async () => ({
        connected: true,
        readyState: 1,
        readyStateLabel: 'connected',
        latencyMs: 3,
      }),
    });

    const response = await request(app).get('/api/v1/health/ready');

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe('ready');
    expect(response.body.data.checks.database).toEqual({
      status: 'up',
      latencyMs: 3,
    });
  });

  it('GET /api/v1/health/ready returns 503 when MongoDB is unavailable', async () => {
    const app = createApp({
      env: testEnv,
      logger,
      checkDb: async () => ({
        connected: false,
        readyState: 0,
        readyStateLabel: 'disconnected',
      }),
    });

    const response = await request(app).get('/api/v1/health/ready');

    expect(response.status).toBe(503);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('SERVICE_UNAVAILABLE');
    expect(JSON.stringify(response.body)).not.toContain('mongodb://');
  });

  it('returns consistent 404 JSON response for unknown routes', async () => {
    const app = createApp({
      env: testEnv,
      logger,
      checkDb: async () => ({
        connected: true,
        readyState: 1,
        readyStateLabel: 'connected',
      }),
    });

    const response = await request(app).get('/api/v1/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('ROUTE_NOT_FOUND');
    expect(response.body.meta.requestId).toBeTruthy();
  });
});
