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
        '*.password',
        '*.token',
        '*.secret',
        '*.MONGODB_URI',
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
