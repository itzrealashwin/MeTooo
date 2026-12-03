import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as createClient } from 'socket.io-client';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { closeSocketServer, createSocketServer } from '../src/realtime/socket.server.js';

const testEnv = parseEnv({
  NODE_ENV: 'test',
  PORT: '4000',
  API_PREFIX: '/api/v1',
  MONGODB_URI: 'mongodb://127.0.0.1:27017/metooo_test',
  CORS_ORIGIN: 'http://localhost:5173',
  LOG_LEVEL: 'silent',
});

const logger = createLogger({ level: 'silent', nodeEnv: 'test' });

describe('Socket.IO foundation', () => {
  it('accepts client connections and shuts down gracefully', async () => {
    const app = createApp({ env: testEnv, logger });
    const httpServer = createServer(app);
    const io = createSocketServer({
      httpServer,
      corsOrigin: testEnv.CORS_ORIGIN,
      logger,
    });

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });

    const address = httpServer.address() as AddressInfo;
    const url = `http://127.0.0.1:${address.port}`;

    const client = createClient(url, {
      transports: ['websocket'],
      autoConnect: true,
    });

    try {
      await new Promise<void>((resolve, reject) => {
        client.on('connect', () => resolve());
        client.on('connect_error', (err) => reject(err));
      });

      expect(client.connected).toBe(true);
    } finally {
      client.disconnect();
      await closeSocketServer(io, logger);
      if (httpServer.listening) {
        await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      }
    }
  });
});
