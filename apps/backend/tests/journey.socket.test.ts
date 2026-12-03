import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { io as createClient, type Socket } from 'socket.io-client';
import { afterEach, describe, expect, it } from 'vitest';
import { createLogger } from '../src/config/logger.js';
import { InMemoryJourneyRepository } from '../src/modules/journey/journey.repository.js';
import { JourneyService } from '../src/modules/journey/journey.service.js';
import { PUNE_METRO_SEED } from '../src/modules/metro/metro.seed.js';
import { InMemoryMetroRepository, MetroService } from '../src/modules/metro/metro.service.js';
import {
  closeSocketServer,
  createSocketRealtimeEmitter,
  createSocketServer,
} from '../src/realtime/socket.server.js';

function waitForEvent<T>(socket: Socket, event: string): Promise<T> {
  return new Promise((resolve) => {
    socket.once(event, (payload: T) => resolve(payload));
  });
}

describe('Socket.IO room authorization & transfer pause enforcement', () => {
  let activeCleanup: (() => Promise<void>) | null = null;

  afterEach(async () => {
    if (activeCleanup) {
      await activeCleanup();
      activeCleanup = null;
    }
  });

  it('joins train room on match and revokes access when entering transfer', async () => {
    const logger = createLogger({ level: 'silent', nodeEnv: 'test' });
    const metroService = new MetroService(new InMemoryMetroRepository(PUNE_METRO_SEED));
    const journeyService = new JourneyService({
      metroService,
      repository: new InMemoryJourneyRepository(),
    });

    const httpServer = createServer();
    const io = createSocketServer({
      httpServer,
      corsOrigin: 'http://localhost:5173',
      logger,
      journeyService,
    });
    journeyService.setRealtimeEmitter(createSocketRealtimeEmitter(io));

    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => resolve());
    });
    const address = httpServer.address() as AddressInfo;
    const url = `http://127.0.0.1:${address.port}`;

    const client = createClient(url, {
      transports: ['websocket'],
      auth: { passengerId: 'psg_socket_1' },
    });

    activeCleanup = async () => {
      client.disconnect();
      await closeSocketServer(io, logger);
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
    };

    await new Promise<void>((resolve, reject) => {
      client.on('connect', () => resolve());
      client.on('connect_error', (err) => reject(err));
    });

    const { journey } = await journeyService.createJourney({
      passengerId: 'psg_socket_1',
      fromStationId: 'PCMC',
      toStationId: 'VANAZ',
    });

    // 1. Before train match, joining or messaging is denied
    const deniedBeforeMatch = await new Promise<{ ok: boolean; code?: string }>((resolve) => {
      client.emit('room:message', { roomId: 'train:PURPLE:P-99', text: 'hello' }, resolve);
    });
    expect(deniedBeforeMatch.ok).toBe(false);
    expect(deniedBeforeMatch.code).toBe('ROOM_ACCESS_DENIED');

    // 2. Match train -> passenger joins room & can send messages
    const membershipJoinedPromise = waitForEvent<{ action: string; roomId: string }>(
      client,
      'room:membership_changed',
    );
    await journeyService.assignTrainToActiveLeg(journey.journeyId, 0, 'P-99');
    const joinedEvent = await membershipJoinedPromise;
    expect(joinedEvent.action).toBe('JOINED');
    expect(joinedEvent.roomId).toBe('train:PURPLE:P-99');

    const sentOk = await new Promise<{ ok: boolean }>((resolve) => {
      client.emit('room:message', { roomId: 'train:PURPLE:P-99', text: 'On board!' }, resolve);
    });
    expect(sentOk.ok).toBe(true);

    // 3. Arrive at interchange -> previous room is PAUSED & messaging is blocked
    const membershipPausedPromise = waitForEvent<{ action: string; roomId: string }>(
      client,
      'room:membership_changed',
    );
    await journeyService.arriveAtInterchange(journey.journeyId, 0);
    const pausedEvent = await membershipPausedPromise;
    expect(pausedEvent.action).toBe('PAUSED');
    expect(pausedEvent.roomId).toBe('train:PURPLE:P-99');

    const deniedInTransfer = await new Promise<{ ok: boolean; code?: string }>((resolve) => {
      client.emit('room:message', { roomId: 'train:PURPLE:P-99', text: 'Still there?' }, resolve);
    });
    expect(deniedInTransfer.ok).toBe(false);
    expect(deniedInTransfer.code).toBe('ROOM_ACCESS_DENIED');
  });
});
