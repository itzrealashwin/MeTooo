import type { CorsOptions } from 'cors';

export function parseAllowedOrigins(corsOrigin: string): string[] {
  return corsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

const PRIVATE_LAN_DEV_ORIGIN_REGEX =
  /^https?:\/\/(localhost|127\.0\.0\.1|10\.\d{1,3}\.\d{1,3}\.\d{1,3}|192\.168\.\d{1,3}\.\d{1,3}|172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}):5173$/;

export function isOriginAllowed(
  requestOrigin: string,
  allowedOrigins: readonly string[],
  allowDevLanOrigins: boolean,
): boolean {
  if (allowedOrigins.includes(requestOrigin)) {
    return true;
  }

  if (allowDevLanOrigins && PRIVATE_LAN_DEV_ORIGIN_REGEX.test(requestOrigin)) {
    return true;
  }

  return false;
}

export function createCorsOptions(
  corsOrigin: string,
  options?: { allowDevLanOrigins?: boolean },
): CorsOptions {
  const allowedOrigins = parseAllowedOrigins(corsOrigin);
  const allowDevLanOrigins = options?.allowDevLanOrigins ?? false;

  return {
    origin(requestOrigin, callback) {
      // Allow requests without an Origin header (e.g., server-to-server, curl, health probes)
      if (!requestOrigin) {
        callback(null, true);
        return;
      }

      if (isOriginAllowed(requestOrigin, allowedOrigins, allowDevLanOrigins)) {
        callback(null, true);
        return;
      }

      callback(new Error(`Origin ${requestOrigin} is not allowed by CORS`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Request-Id',
      'x-passenger-id',
      'x-metro-verified',
      'Idempotency-Key',
    ],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id', 'Idempotency-Key'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  };
}
