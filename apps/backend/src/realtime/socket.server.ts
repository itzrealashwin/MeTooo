import type { Server as HttpServer } from 'node:http';
import type { Logger } from 'pino';
import { Server as SocketIOServer } from 'socket.io';
import { createCorsOptions } from '../config/cors.js';

export interface SocketServerOptions {
  httpServer: HttpServer;
  corsOrigin: string;
  allowDevLanOrigins?: boolean;
  logger: Logger;
}

/**
 * Registers future business namespaces and event handlers.
 * Kept isolated from Socket.IO server initialization.
 *
 * Scaling note:
 * In-memory Socket.IO state only works for a single backend instance.
 * When scaling horizontally across multiple instances, attach a shared adapter
 * (e.g., `@socket.io/redis-adapter`) here before registering namespaces.
 */
function registerSocketHandlers(io: SocketIOServer, logger: Logger): void {
  io.on('connection', (socket) => {
    logger.info({ socketId: socket.id }, 'Socket.IO client connected');

    socket.on('error', (err) => {
      logger.error({ err, socketId: socket.id }, 'Socket.IO client error');
    });

    socket.on('disconnect', (reason) => {
      logger.info({ socketId: socket.id, reason }, 'Socket.IO client disconnected');
    });
  });
}

export function createSocketServer(options: SocketServerOptions): SocketIOServer {
  const { httpServer, corsOrigin, allowDevLanOrigins, logger } = options;

  const io = new SocketIOServer(httpServer, {
    cors: createCorsOptions(corsOrigin, { allowDevLanOrigins }),
    transports: ['websocket', 'polling'],
    pingInterval: 25_000,
    pingTimeout: 20_000,
    maxHttpBufferSize: 100 * 1024, // 100 KB aligned with HTTP limits
  });

  io.engine.on('connection_error', (err) => {
    logger.warn(
      {
        code: err.code,
        message: err.message,
      },
      'Socket.IO engine connection error',
    );
  });

  registerSocketHandlers(io, logger);
  logger.info('Socket.IO server initialized');

  return io;
}

export async function closeSocketServer(io: SocketIOServer, logger?: Logger): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    io.close((err) => {
      if (err) {
        reject(err);
        return;
      }
      logger?.info('Socket.IO server closed gracefully');
      resolve();
    });
  });
}
