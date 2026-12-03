import mongoose from 'mongoose';
import type { Logger } from 'pino';
import type { AppEnv } from './env.js';

export interface DatabaseHealth {
  connected: boolean;
  readyState: number;
  readyStateLabel: string;
  latencyMs?: number;
}

const READY_STATE_LABELS: Record<number, string> = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let listenersRegistered = false;

export function registerDatabaseListeners(logger: Logger): void {
  if (listenersRegistered) {
    return;
  }

  mongoose.connection.on('connected', () => {
    logger.info('MongoDB connection established');
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB connection disconnected');
  });

  mongoose.connection.on('reconnected', () => {
    logger.info('MongoDB connection reconnected');
  });

  mongoose.connection.on('error', (err) => {
    logger.error({ err }, 'MongoDB connection error');
  });

  listenersRegistered = true;
}

export async function connectDatabase(env: AppEnv, logger: Logger): Promise<void> {
  registerDatabaseListeners(logger);

  mongoose.set('strictQuery', true);

  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: env.MONGO_SERVER_SELECTION_TIMEOUT_MS,
    connectTimeoutMS: env.MONGO_CONNECT_TIMEOUT_MS,
    maxPoolSize: 10,
    minPoolSize: 1,
  });
}

export async function disconnectDatabase(logger?: Logger): Promise<void> {
  if (mongoose.connection.readyState === 0) {
    return;
  }

  await mongoose.disconnect();
  logger?.info('MongoDB connection closed gracefully');
}

export async function checkDatabaseHealth(timeoutMs: number): Promise<DatabaseHealth> {
  const readyState = mongoose.connection.readyState;
  const readyStateLabel = READY_STATE_LABELS[readyState] ?? 'unknown';

  if (readyState !== 1 || !mongoose.connection.db) {
    return {
      connected: false,
      readyState,
      readyStateLabel,
    };
  }

  const startedAt = Date.now();
  let timer: NodeJS.Timeout | undefined;

  try {
    await Promise.race([
      mongoose.connection.db.admin().ping(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new Error('MongoDB ping timed out'));
        }, timeoutMs);
      }),
    ]);

    return {
      connected: true,
      readyState,
      readyStateLabel,
      latencyMs: Date.now() - startedAt,
    };
  } catch {
    return {
      connected: false,
      readyState,
      readyStateLabel,
    };
  } finally {
    if (timer) {
      clearTimeout(timer);
    }
  }
}
