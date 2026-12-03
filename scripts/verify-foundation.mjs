/**
 * Smoke-checks a running Metooo backend instance:
 *  1. GET /api/v1/health/live
 *  2. GET /api/v1/health/ready
 *  3. Socket.IO handshake & clean disconnect
 *
 * Usage:
 *   node scripts/verify-foundation.mjs [baseUrl]
 * Example:
 *   node scripts/verify-foundation.mjs http://127.0.0.1:4000
 */

import { io } from 'socket.io-client';

const baseUrl = (process.argv[2] ?? 'http://127.0.0.1:4000').replace(/\/$/, '');
const apiPrefix = process.env.API_PREFIX ?? '/api/v1';

async function checkEndpoint(path) {
  const response = await fetch(`${baseUrl}${apiPrefix}${path}`);
  const body = await response.json();
  return { status: response.status, body };
}

async function checkSocket() {
  return new Promise((resolve, reject) => {
    const client = io(baseUrl, {
      transports: ['websocket', 'polling'],
      timeout: 5000,
    });

    const timer = setTimeout(() => {
      client.disconnect();
      reject(new Error('Socket.IO connection timed out'));
    }, 5000);

    client.on('connect', () => {
      clearTimeout(timer);
      const socketId = client.id;
      client.disconnect();
      resolve({ connected: true, socketId });
    });

    client.on('connect_error', (err) => {
      clearTimeout(timer);
      client.disconnect();
      reject(err);
    });
  });
}

async function main() {
  const live = await checkEndpoint('/health/live');
  console.log('GET /health/live:', live.status, JSON.stringify(live.body));
  if (live.status !== 200) {
    process.exitCode = 1;
  }

  const ready = await checkEndpoint('/health/ready');
  console.log('GET /health/ready:', ready.status, JSON.stringify(ready.body));
  if (ready.status !== 200) {
    process.exitCode = 1;
  }

  const socketResult = await checkSocket();
  console.log('Socket.IO handshake:', JSON.stringify(socketResult));
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
