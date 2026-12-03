import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import type { NicknameAvailabilityPort } from '../src/modules/passenger-entry/nickname-availability.port.js';

const testEnv = parseEnv({
  NODE_ENV: 'test',
  PORT: '4000',
  API_PREFIX: '/api/v1',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/metooo_test',
  CORS_ORIGIN: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
  PROHIBITED_DISPLAY_NAMES: 'reservedterm',
});

const logger = createLogger({ level: 'silent', nodeEnv: 'test' });

describe('POST /api/v1/passenger-entry/validate-name', () => {
  it('validates and normalizes a valid display name independently of frontend', async () => {
    const app = createApp({ env: testEnv, logger });

    const response = await request(app)
      .post('/api/v1/passenger-entry/validate-name')
      .send({ displayName: '  Ananya Joshi  ' });

    expect(response.status).toBe(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data).toEqual({
      displayName: 'Ananya Joshi',
      normalizedName: 'ananya joshi',
      isValid: true,
      availabilityStatus: 'pending_room_context',
    });
  });

  it('rejects invalid names sent directly to backend (bypassing frontend)', async () => {
    const app = createApp({ env: testEnv, logger });

    const shortRes = await request(app)
      .post('/api/v1/passenger-entry/validate-name')
      .send({ displayName: 'Ab' });
    expect(shortRes.status).toBe(400);
    expect(shortRes.body.error.code).toBe('DISPLAY_NAME_TOO_SHORT');

    const badCharRes = await request(app)
      .post('/api/v1/passenger-entry/validate-name')
      .send({ displayName: 'Rider_99' });
    expect(badCharRes.status).toBe(400);
    expect(badCharRes.body.error.code).toBe('DISPLAY_NAME_UNSUPPORTED_CHARACTERS');

    const prohibitedRes = await request(app)
      .post('/api/v1/passenger-entry/validate-name')
      .send({ displayName: 'Reserved Term' });
    expect(prohibitedRes.status).toBe(400);
    expect(prohibitedRes.body.error.code).toBe('DISPLAY_NAME_PROHIBITED_TERM');
  });

  it('uses the nickname availability boundary without trusting frontend-supplied roomId', async () => {
    const checkAvailability = vi.fn().mockResolvedValue({
      available: true,
      status: 'pending_room_context',
    });
    const availabilityPort: NicknameAvailabilityPort = { checkAvailability };

    const app = createApp({
      env: testEnv,
      logger,
      nicknameAvailabilityPort: availabilityPort,
    });

    const response = await request(app).post('/api/v1/passenger-entry/validate-name').send({
      displayName: 'Kiran Kulkarni',
      roomId: 'spoofed-room-123',
    });

    expect(response.status).toBe(200);
    expect(checkAvailability).toHaveBeenCalledTimes(1);
    expect(checkAvailability).toHaveBeenCalledWith('kiran kulkarni');
  });

  it('returns 400 DISPLAY_NAME_TAKEN when room-scoped availability boundary rejects a duplicate', async () => {
    const availabilityPort: NicknameAvailabilityPort = {
      checkAvailability: vi.fn().mockResolvedValue({
        available: false,
        status: 'taken',
      }),
    };

    const app = createApp({
      env: testEnv,
      logger,
      nicknameAvailabilityPort: availabilityPort,
    });

    const response = await request(app)
      .post('/api/v1/passenger-entry/validate-name')
      .send({ displayName: 'Kiran Kulkarni' });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('DISPLAY_NAME_TAKEN');
  });
});
