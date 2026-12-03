import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env.js';

describe('Environment validation (parseEnv)', () => {
  const validEnv = {
    NODE_ENV: 'development',
    PORT: '4000',
    API_PREFIX: '/api/v1',
    MONGODB_URI: 'mongodb://metooo_admin:secret@127.0.0.1:27017/metooo?authSource=admin',
    CORS_ORIGIN: 'http://localhost:5173',
    LOG_LEVEL: 'debug',
  };

  it('parses valid environment variables and applies defaults', () => {
    const parsed = parseEnv(validEnv);

    expect(parsed.NODE_ENV).toBe('development');
    expect(parsed.PORT).toBe(4000);
    expect(parsed.API_PREFIX).toBe('/api/v1');
    expect(parsed.BODY_LIMIT).toBe('100kb');
    expect(parsed.RATE_LIMIT_MAX).toBe(120);
  });

  it('rejects missing MONGODB_URI', () => {
    const { MONGODB_URI: _, ...withoutUri } = validEnv;
    expect(() => parseEnv(withoutUri)).toThrow(/MONGODB_URI/);
  });

  it('rejects non-MongoDB URI schemes', () => {
    expect(() =>
      parseEnv({
        ...validEnv,
        MONGODB_URI: 'postgresql://localhost:5432/metooo',
      }),
    ).toThrow(/mongodb:\/\//);
  });

  it('rejects invalid PORT values', () => {
    expect(() =>
      parseEnv({
        ...validEnv,
        PORT: '99999',
      }),
    ).toThrow(/PORT/);
  });

  it('rejects API_PREFIX without leading slash', () => {
    expect(() =>
      parseEnv({
        ...validEnv,
        API_PREFIX: 'api/v1',
      }),
    ).toThrow(/API_PREFIX/);
  });

  it('requires strong SESSION_HASH_SECRET and Secure cookies in production', () => {
    expect(() =>
      parseEnv({
        ...validEnv,
        NODE_ENV: 'production',
      }),
    ).toThrow(/SESSION_HASH_SECRET/);

    expect(() =>
      parseEnv({
        ...validEnv,
        NODE_ENV: 'production',
        SESSION_HASH_SECRET: 'production-super-strong-secret-key-0123456789',
        SESSION_COOKIE_SECURE: 'false',
      }),
    ).toThrow(/SESSION_COOKIE_SECURE/);

    const prodParsed = parseEnv({
      ...validEnv,
      NODE_ENV: 'production',
      SESSION_HASH_SECRET: 'production-super-strong-secret-key-0123456789',
    });
    expect(prodParsed.SESSION_COOKIE_SECURE).toBe(true);
  });
});
