import pino, { type Logger } from 'pino';

export function createLogger(options: { level: string; nodeEnv: string }): Logger {
  const isDevelopment = options.nodeEnv === 'development';

  return pino({
    level: options.nodeEnv === 'test' ? 'silent' : options.level,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.headers["set-cookie"]',
        'res.headers["set-cookie"]',
        '*.password',
        '*.token',
        '*.secret',
        '*.sessionSecret',
        '*.sessionSecretHash',
        '*.SESSION_HASH_SECRET',
        '*.MONGODB_URI',
        '*.latitude',
        '*.longitude',
        'req.body.latitude',
        'req.body.longitude',
        '*.associatedIdentityReference',
        '*.IP_HMAC_SECRET',
        '*.ADMIN_API_TOKEN',
      ],
      censor: '[REDACTED]',
    },
    ...(isDevelopment
      ? {
          transport: {
            target: 'pino-pretty',
            options: {
              colorize: true,
              translateTime: 'SYS:standard',
              ignore: 'pid,hostname',
            },
          },
        }
      : {}),
  });
}
