import { describe, expect, it } from 'vitest';
import { isOriginAllowed } from '../src/config/cors.js';

describe('CORS origin validation', () => {
  const configured = ['http://localhost:5173'];

  it('allows private LAN dev origins on port 5173 only when allowDevLanOrigins is enabled', () => {
    expect(isOriginAllowed('http://192.168.1.42:5173', configured, true)).toBe(true);
    expect(isOriginAllowed('http://10.0.0.12:5173', configured, true)).toBe(true);
    expect(isOriginAllowed('http://172.16.5.20:5173', configured, true)).toBe(true);
    expect(isOriginAllowed('http://127.0.0.1:5173', configured, true)).toBe(true);
    expect(isOriginAllowed('https://evil.example.com', configured, true)).toBe(false);
  });

  it('restricts strictly to configured CORS_ORIGIN when allowDevLanOrigins is false', () => {
    expect(isOriginAllowed('http://localhost:5173', configured, false)).toBe(true);
    expect(isOriginAllowed('http://192.168.1.42:5173', configured, false)).toBe(false);
  });
});
