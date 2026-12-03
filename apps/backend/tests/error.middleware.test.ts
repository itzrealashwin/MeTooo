import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createLogger } from '../src/config/logger.js';
import { createErrorMiddleware } from '../src/middleware/error.middleware.js';
import { requestIdMiddleware } from '../src/middleware/request-id.middleware.js';
import { validateRequest } from '../src/middleware/validation.middleware.js';
import { AppError } from '../src/shared/errors/app-error.js';

const logger = createLogger({ level: 'silent', nodeEnv: 'test' });

function buildTestApp(isProduction: boolean) {
  const app = express();
  app.use(requestIdMiddleware);
  app.use(express.json());

  app.post(
    '/validate',
    validateRequest({
      body: z.object({
        stationCode: z.string().min(2),
      }),
    }),
    (_req, res) => {
      res.status(200).json({ ok: true });
    },
  );

  app.get('/app-error', () => {
    throw AppError.badRequest('Invalid metro line identifier', 'INVALID_LINE', {
      field: 'lineId',
    });
  });

  app.get('/unexpected', () => {
    throw new Error('mongodb://secret:password@internal-host:27017 leaked detail');
  });

  app.use(createErrorMiddleware({ logger, isProduction }));
  return app;
}

describe('Error and validation middleware', () => {
  it('returns 400 VALIDATION_ERROR for invalid Zod payload', async () => {
    const app = buildTestApp(false);
    const response = await request(app).post('/validate').send({ stationCode: 'A' });

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.details).toHaveLength(1);
  });

  it('returns AppError status and code cleanly', async () => {
    const app = buildTestApp(false);
    const response = await request(app).get('/app-error');

    expect(response.status).toBe(400);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('INVALID_LINE');
    expect(response.body.error.message).toBe('Invalid metro line identifier');
  });

  it('hides internal error messages and details in production mode', async () => {
    const app = buildTestApp(true);
    const response = await request(app).get('/unexpected');

    expect(response.status).toBe(500);
    expect(response.body.success).toBe(false);
    expect(response.body.error.code).toBe('INTERNAL_ERROR');
    expect(response.body.error.message).toBe('An unexpected error occurred');
    expect(JSON.stringify(response.body)).not.toContain('secret');
    expect(JSON.stringify(response.body)).not.toContain('stack');
  });

  it('handles malformed JSON safely', async () => {
    const app = buildTestApp(true);
    const response = await request(app)
      .post('/validate')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('INVALID_JSON');
  });
});
