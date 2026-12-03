import { createServer } from 'node:http';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { getEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { closeSocketServer, createSocketServer } from './realtime/socket.server.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

async function bootstrap(): Promise<void> {
  const env = getEnv();
  const logger = createLogger({ level: env.LOG_LEVEL, nodeEnv: env.NODE_ENV });

  try {
    await connectDatabase(env, logger);
  } catch (err) {
    logger.fatal({ err }, 'Failed to connect to MongoDB on startup');
    process.exit(1);
  }

  const app = createApp({ env, logger });
  const httpServer = createServer(app);
  const io = createSocketServer({
    httpServer,
    corsOrigin: env.CORS_ORIGIN,
    allowDevLanOrigins: env.NODE_ENV === 'development',
    logger,
  });

  httpServer.listen(env.PORT, () => {
    logger.info(
      {
        port: env.PORT,
        apiPrefix: env.API_PREFIX,
        nodeEnv: env.NODE_ENV,
      },
      'Metooo backend server listening',
    );
  });

  let isShuttingDown = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (isShuttingDown) {
      return;
    }
    isShuttingDown = true;

    logger.info({ signal }, 'Graceful shutdown initiated');

    const forceExitTimer = setTimeout(() => {
      logger.error('Graceful shutdown timed out, forcing exit');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExitTimer.unref();

    try {
      await closeSocketServer(io, logger);

      await new Promise<void>((resolve, reject) => {
        httpServer.close((err) => {
          if (err) {
            reject(err);
            return;
          }
          logger.info('HTTP server closed gracefully');
          resolve();
        });
      });

      await disconnectDatabase(logger);

      clearTimeout(forceExitTimer);
      logger.info('Shutdown complete');
      process.exit(0);
    } catch (err) {
      logger.error({ err }, 'Error during graceful shutdown');
      process.exit(1);
    }
  };

  process.on('SIGINT', () => {
    void shutdown('SIGINT');
  });

  process.on('SIGTERM', () => {
    void shutdown('SIGTERM');
  });

  process.on('unhandledRejection', (reason) => {
    logger.error({ reason }, 'Unhandled promise rejection');
  });

  process.on('uncaughtException', (err) => {
    logger.fatal({ err }, 'Uncaught exception');
    void shutdown('uncaughtException');
  });
}

void bootstrap();
