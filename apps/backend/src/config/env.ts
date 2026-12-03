import { createHmac } from 'node:crypto';
import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  API_PREFIX: z
    .string()
    .trim()
    .min(1)
    .refine((val) => val.startsWith('/'), {
      message: 'API_PREFIX must start with "/"',
    })
    .default('/api/v1'),
  MONGODB_URI: z
    .string()
    .trim()
    .min(1, 'MONGODB_URI is required')
    .refine((val) => val.startsWith('mongodb://') || val.startsWith('mongodb+srv://'), {
      message: 'MONGODB_URI must start with mongodb:// or mongodb+srv://',
    }),
  CORS_ORIGIN: z.string().trim().min(1, 'CORS_ORIGIN is required').default('http://localhost:5173'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  BODY_LIMIT: z.string().trim().min(1).default('100kb'),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  MONGO_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().positive().default(5_000),
  MONGO_CONNECT_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
  MONGO_HEALTH_TIMEOUT_MS: z.coerce.number().int().positive().default(3_000),
  TRANSFER_TIMEOUT_MINUTES: z.coerce.number().int().positive().default(15),
});
const DEV_FALLBACK_SESSION_HASH_SECRET =
  'metooo-local-dev-only-session-hash-secret-do-not-use-in-prod';
const DEV_FALLBACK_IP_HMAC_SECRET = 'metooo-local-dev-only-ip-hmac-secret-do-not-use-prod';

function parseOptionalBoolean(defaultValue: boolean) {
  return z
    .union([z.boolean(), z.enum(['true', 'false'])])
    .optional()
    .transform((val) => {
      if (val === undefined) {
        return defaultValue;
      }
      return val === true || val === 'true';
    });
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    API_PREFIX: z
      .string()
      .trim()
      .min(1)
      .refine((val) => val.startsWith('/'), {
        message: 'API_PREFIX must start with "/"',
      })
      .default('/api/v1'),
    MONGODB_URI: z
      .string()
      .trim()
      .min(1, 'MONGODB_URI is required')
      .refine((val) => val.startsWith('mongodb://') || val.startsWith('mongodb+srv://'), {
        message: 'MONGODB_URI must start with mongodb:// or mongodb+srv://',
      }),
    CORS_ORIGIN: z
      .string()
      .trim()
      .min(1, 'CORS_ORIGIN is required')
      .default('http://localhost:5173'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    BODY_LIMIT: z.string().trim().min(1).default('100kb'),
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
    MONGO_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().positive().default(5_000),
    MONGO_CONNECT_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
    MONGO_HEALTH_TIMEOUT_MS: z.coerce.number().int().positive().default(3_000),
    PROHIBITED_DISPLAY_NAMES: z.string().trim().default(''),
    SESSION_COOKIE_NAME: z
      .string()
      .trim()
      .min(1)
      .regex(/^[A-Za-z0-9_-]+$/, 'SESSION_COOKIE_NAME must contain only letters, digits, _ or -')
      .default('metooo_sid'),
    SESSION_MAX_AGE: z.coerce
      .number()
      .int()
      .min(60_000)
      .max(7 * 24 * 60 * 60 * 1000)
      .default(4 * 60 * 60 * 1000),
    SESSION_COOKIE_SECURE: z.union([z.boolean(), z.enum(['true', 'false'])]).optional(),
    SESSION_COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    SESSION_HASH_SECRET: z.string().trim().optional(),
    SESSION_IDLE_TIMEOUT_MS: z.coerce.number().int().min(0).default(0),
    IDEMPOTENCY_RETENTION: z.coerce
      .number()
      .int()
      .min(60_000)
      .max(7 * 24 * 60 * 60 * 1000)
      .default(24 * 60 * 60 * 1000),
    METRO_GEOFENCE_ENABLED: z.union([z.boolean(), z.enum(['true', 'false'])]).optional(),
    LOCATION_MAX_ACCURACY_METERS: z.coerce.number().positive().max(2000).default(150),
    LOCATION_MAX_AGE_SECONDS: z.coerce.number().int().positive().max(300).default(30),
    LOCATION_FUTURE_TOLERANCE_SECONDS: z.coerce.number().int().min(0).max(60).default(10),
    LOCATION_CHECK_INTERVAL_SECONDS: z.coerce.number().int().min(5).max(300).default(20),
    LOCATION_STALE_AFTER_SECONDS: z.coerce.number().int().min(10).max(600).default(60),
    LOCATION_GRACE_PERIOD_SECONDS: z.coerce.number().int().min(10).max(900).default(120),
    LOCATION_REQUIRED_SUCCESS_COUNT: z.coerce.number().int().min(1).max(5).default(1),
    LOCATION_EVENT_RETENTION_SECONDS: z.coerce.number().int().min(60).max(604800).default(86400),
    LOCATION_REVOKE_ON_OUTSIDE_AREA: z.union([z.boolean(), z.enum(['true', 'false'])]).optional(),
    LOCATION_REVOKE_ON_GRACE_EXPIRY: z.union([z.boolean(), z.enum(['true', 'false'])]).optional(),
    MAX_VIOLATIONS: z.coerce.number().int().min(1).max(20).default(5),
    VIOLATION_WINDOW_HOURS: z.coerce.number().positive().max(720).default(24),
    SUSPENSION_DURATION_HOURS: z.coerce.number().positive().max(720).default(24),
    VIOLATION_RETENTION_DAYS: z.coerce.number().int().min(1).max(365).default(30),
    IP_HMAC_SECRET: z.string().trim().optional(),
    ADMIN_API_TOKEN: z.string().trim().optional(),
  })
  .superRefine((data, ctx) => {
    const isProduction = data.NODE_ENV === 'production';

    if (isProduction) {
      if (!data.SESSION_HASH_SECRET || data.SESSION_HASH_SECRET.length < 32) {
        ctx.addIssue({
          code: 'custom',
          path: ['SESSION_HASH_SECRET'],
          message: 'SESSION_HASH_SECRET must be at least 32 characters in production',
        });
      }

      if (data.SESSION_HASH_SECRET === DEV_FALLBACK_SESSION_HASH_SECRET) {
        ctx.addIssue({
          code: 'custom',
          path: ['SESSION_HASH_SECRET'],
          message: 'SESSION_HASH_SECRET cannot use the development fallback value in production',
        });
      }

      const secureExplicitFalse =
        data.SESSION_COOKIE_SECURE === false || data.SESSION_COOKIE_SECURE === 'false';
      if (secureExplicitFalse) {
        ctx.addIssue({
          code: 'custom',
          path: ['SESSION_COOKIE_SECURE'],
          message: 'SESSION_COOKIE_SECURE must be true in production',
        });
      }

      const geofenceExplicitFalse =
        data.METRO_GEOFENCE_ENABLED === false || data.METRO_GEOFENCE_ENABLED === 'false';
      if (geofenceExplicitFalse) {
        ctx.addIssue({
          code: 'custom',
          path: ['METRO_GEOFENCE_ENABLED'],
          message: 'METRO_GEOFENCE_ENABLED cannot be false in production',
        });
      }

      if (
        data.IP_HMAC_SECRET !== undefined &&
        (data.IP_HMAC_SECRET.length < 32 || data.IP_HMAC_SECRET === DEV_FALLBACK_IP_HMAC_SECRET)
      ) {
        ctx.addIssue({
          code: 'custom',
          path: ['IP_HMAC_SECRET'],
          message:
            'IP_HMAC_SECRET must be at least 32 characters and not use the development fallback in production',
        });
      }
    } else if (data.SESSION_HASH_SECRET !== undefined && data.SESSION_HASH_SECRET.length < 16) {
      ctx.addIssue({
        code: 'custom',
        path: ['SESSION_HASH_SECRET'],
        message: 'SESSION_HASH_SECRET must be at least 16 characters when specified',
      });
    }

    if (
      data.ADMIN_API_TOKEN !== undefined &&
      data.ADMIN_API_TOKEN.length > 0 &&
      data.ADMIN_API_TOKEN.length < 16
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['ADMIN_API_TOKEN'],
        message: 'ADMIN_API_TOKEN must be at least 16 characters when specified',
      });
    }

    if (data.SESSION_IDLE_TIMEOUT_MS > 0 && data.SESSION_IDLE_TIMEOUT_MS < 60_000) {
      ctx.addIssue({
        code: 'custom',
        path: ['SESSION_IDLE_TIMEOUT_MS'],
        message: 'SESSION_IDLE_TIMEOUT_MS must be 0 (disabled) or at least 60000 ms',
      });
    }
  })
  .transform((data) => {
    const defaultSecure = data.NODE_ENV === 'production';
    const secureParsed = parseOptionalBoolean(defaultSecure).parse(data.SESSION_COOKIE_SECURE);

    const resolvedSessionSecret = data.SESSION_HASH_SECRET || DEV_FALLBACK_SESSION_HASH_SECRET;
    const resolvedIpHmacSecret =
      data.IP_HMAC_SECRET ||
      (data.NODE_ENV === 'production'
        ? createHmac('sha256', resolvedSessionSecret).update('metooo:ip-hmac-key:v1').digest('hex')
        : DEV_FALLBACK_IP_HMAC_SECRET);

    return {
      ...data,
      SESSION_COOKIE_SECURE: secureParsed,
      SESSION_HASH_SECRET: resolvedSessionSecret,
      METRO_GEOFENCE_ENABLED: parseOptionalBoolean(true).parse(data.METRO_GEOFENCE_ENABLED),
      LOCATION_REVOKE_ON_OUTSIDE_AREA: parseOptionalBoolean(true).parse(
        data.LOCATION_REVOKE_ON_OUTSIDE_AREA,
      ),
      LOCATION_REVOKE_ON_GRACE_EXPIRY: parseOptionalBoolean(true).parse(
        data.LOCATION_REVOKE_ON_GRACE_EXPIRY,
      ),
      IP_HMAC_SECRET: resolvedIpHmacSecret,
    };
  });

export type AppEnv = z.infer<typeof envSchema>;

export function parseEnv(rawEnv: Record<string, string | undefined>): AppEnv {
  const result = envSchema.safeParse(rawEnv);

  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${formatted}`);
  }

  return result.data;
}

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (!cachedEnv) {
    cachedEnv = parseEnv(process.env);
  }
  return cachedEnv;
}
