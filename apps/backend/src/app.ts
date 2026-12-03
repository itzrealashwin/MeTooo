import cors from 'cors';
import express, { type Express } from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { createCorsOptions } from './config/cors.js';
import type { AppEnv } from './config/env.js';
import { createErrorMiddleware } from './middleware/error.middleware.js';
import { notFoundMiddleware } from './middleware/not-found.middleware.js';
import { requestIdMiddleware } from './middleware/request-id.middleware.js';
import { createHealthRouter } from './modules/health/health.routes.js';
import type { DatabaseHealthChecker } from './modules/health/health.service.js';
import { createJourneyRouter } from './modules/journey/journey.routes.js';
import { MongooseJourneyRepository } from './modules/journey/journey.repository.js';
import { JourneyService } from './modules/journey/journey.service.js';
import { createMetroRouter } from './modules/metro/metro.routes.js';
import { MetroService } from './modules/metro/metro.service.js';
import type { NicknameAvailabilityPort } from './modules/passenger-entry/nickname-availability.port.js';
import { createPassengerEntryRouter } from './modules/passenger-entry/passenger-entry.routes.js';
import type { SessionRepository } from './modules/sessions/sessions.repository.js';
import { createSessionsRouter } from './modules/sessions/sessions.routes.js';

export interface CreateAppOptions {
  env: AppEnv;
  logger: Logger;
  checkDb?: DatabaseHealthChecker;
  metroService?: MetroService;
  journeyService?: JourneyService;
}

export function createApp(options: CreateAppOptions): Express {
  const { env, logger, checkDb } = options;
  const metroService = options.metroService ?? new MetroService();
  const journeyService =
    options.journeyService ??
    new JourneyService({
      metroService,
      repository: new MongooseJourneyRepository(),
      transferTimeoutMinutes: env.TRANSFER_TIMEOUT_MINUTES,
    });
  nicknameAvailabilityPort?: NicknameAvailabilityPort;
  sessionRepository?: SessionRepository;
}

export function createApp(options: CreateAppOptions): Express {
  const { env, logger, checkDb, nicknameAvailabilityPort, sessionRepository } = options;
  const app = express();
  const isProduction = env.NODE_ENV === 'production';

  // Trust first proxy hop in production deployments behind a reverse proxy
  if (isProduction) {
    app.set('trust proxy', 1);
  }

  app.disable('x-powered-by');

  app.use(requestIdMiddleware);

  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => req.requestId ?? 'unknown',
      customLogLevel: (_req, res, err) => {
        if (err || res.statusCode >= 500) {
          return 'error';
        }
        if (res.statusCode >= 400) {
          return 'warn';
        }
        return 'info';
      },
    }),
  );

  app.use(helmet());
  app.use(cors(createCorsOptions(env.CORS_ORIGIN)));
  app.use(express.json({ limit: env.BODY_LIMIT }));
  app.use(express.urlencoded({ extended: true, limit: env.BODY_LIMIT }));

  const apiRateLimiter = rateLimit({
    windowMs: env.RATE_LIMIT_WINDOW_MS,
    max: env.RATE_LIMIT_MAX,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        success: false,
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Too many requests, please try again later',
        },
        meta: {
          requestId: typeof res.locals.requestId === 'string' ? res.locals.requestId : 'unknown',
        },
      });
    },
  });

  app.use(env.API_PREFIX, apiRateLimiter);
  if (env.API_PREFIX !== '/api') {
    app.use('/api', apiRateLimiter);
  }
  app.use(
    `${env.API_PREFIX}/health`,
    createHealthRouter({
      checkDb,
      dbTimeoutMs: env.MONGO_HEALTH_TIMEOUT_MS,
    }),
  );
  app.use(
    `${env.API_PREFIX}/passenger-entry`,
    createPassengerEntryRouter({
      extraProhibitedTermsRaw: env.PROHIBITED_DISPLAY_NAMES,
      availabilityPort: nicknameAvailabilityPort,
    }),
  );

  const sessionsRouter = createSessionsRouter({
    env,
    logger,
    repository: sessionRepository,
  });
  app.use(`${env.API_PREFIX}/sessions`, sessionsRouter);
  if (env.API_PREFIX !== '/api') {
    app.use('/api/sessions', sessionsRouter);
  }

  const metroRouter = createMetroRouter(metroService);
  const journeyRouter = createJourneyRouter({
    journeyService,
    enableDevTriggers: !isProduction,
  });

  app.use(`${env.API_PREFIX}/metro`, metroRouter);
  app.use(`${env.API_PREFIX}/journeys`, journeyRouter);

  if (env.API_PREFIX !== '/api') {
    app.use('/api/metro', metroRouter);
    app.use('/api/journeys', journeyRouter);
  }

  app.use(notFoundMiddleware);
  app.use(createErrorMiddleware({ logger, isProduction }));

  return app;
}
