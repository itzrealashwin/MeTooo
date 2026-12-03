import type { Server as HttpServer } from 'node:http';
import type { Logger } from 'pino';
import { Server as SocketIOServer } from 'socket.io';
import { createCorsOptions } from '../config/cors.js';
import type { JourneyService } from '../modules/journey/journey.service.js';
import type {
  JourneyRealtimeEmitter,
  JourneyRecord,
  RoomMembershipChangedPayload,
} from '../modules/journey/journey.types.js';

export interface SocketServerOptions {
  httpServer: HttpServer;
  corsOrigin: string;
  allowDevLanOrigins?: boolean;
  logger: Logger;
  journeyService?: JourneyService;
}

export function createSocketRealtimeEmitter(io: SocketIOServer): JourneyRealtimeEmitter {
  return {
    emitJourneyUpdated(passengerId: string, journey: JourneyRecord): void {
      io.to(`passenger:${passengerId}`).emit('journey:updated', journey);
    },

    emitRoomMembershipChanged(passengerId: string, payload: RoomMembershipChangedPayload): void {
      const passengerChannel = `passenger:${passengerId}`;

      if (payload.action === 'JOINED') {
        io.in(passengerChannel).socketsJoin(payload.roomId);
      } else {
        // PAUSED or LEFT: immediately revoke room membership server-side
        io.in(passengerChannel).socketsLeave(payload.roomId);
      }

      io.to(passengerChannel).emit('room:membership_changed', payload);
    },
  };
}

/**
 * Registers Socket.IO connection, room authorization, and chat relay handlers.
 */
function registerSocketHandlers(
  io: SocketIOServer,
  logger: Logger,
  journeyService?: JourneyService,
): void {
  io.on('connection', (socket) => {
    const authPassengerId =
      typeof socket.handshake.auth?.passengerId === 'string'
        ? socket.handshake.auth.passengerId.trim()
        : undefined;
    const headerPassengerId =
      typeof socket.handshake.headers['x-passenger-id'] === 'string'
        ? socket.handshake.headers['x-passenger-id'].trim()
        : undefined;

    const passengerId = authPassengerId || headerPassengerId;

    if (passengerId) {
      socket.data.passengerId = passengerId;
      void socket.join(`passenger:${passengerId}`);
    }

    logger.info(
      { socketId: socket.id, passengerId: passengerId ?? null },
      'Socket.IO client connected',
    );

    socket.on(
      'room:join',
      async (
        payload: { roomId?: string },
        ack?: (res: { ok: boolean; code?: string; roomId?: string }) => void,
      ) => {
        const roomId = payload?.roomId?.trim();
        if (!passengerId || !roomId || !journeyService) {
          socket.emit('room:error', {
            code: 'ROOM_ACCESS_DENIED',
            message: 'Passenger session and active journey are required to join a room',
            roomId,
          });
          ack?.({ ok: false, code: 'ROOM_ACCESS_DENIED' });
          return;
        }

        const authorized = await journeyService.isPassengerAuthorizedForRoom(passengerId, roomId);
        if (!authorized) {
          void socket.leave(roomId);
          socket.emit('room:error', {
            code: 'ROOM_ACCESS_DENIED',
            message: 'Not authorized to join this train room',
            roomId,
          });
          ack?.({ ok: false, code: 'ROOM_ACCESS_DENIED' });
          return;
        }

        await socket.join(roomId);
        ack?.({ ok: true, roomId });
      },
    );

    socket.on(
      'room:message',
      async (
        payload: { roomId?: string; text?: string },
        ack?: (res: { ok: boolean; code?: string }) => void,
      ) => {
        const roomId = payload?.roomId?.trim();
        const text = payload?.text?.trim();

        if (!passengerId || !roomId || !text || !journeyService) {
          socket.emit('room:error', {
            code: 'ROOM_ACCESS_DENIED',
            message: 'Unauthorized room message attempt',
            roomId,
          });
          ack?.({ ok: false, code: 'ROOM_ACCESS_DENIED' });
          return;
        }

        const authorized = await journeyService.isPassengerAuthorizedForRoom(passengerId, roomId);
        if (!authorized) {
          void socket.leave(roomId);
          socket.emit('room:error', {
            code: 'ROOM_ACCESS_DENIED',
            message:
              'Room access paused or revoked. You cannot send messages while in transfer, completed, or cancelled.',
            roomId,
          });
          ack?.({ ok: false, code: 'ROOM_ACCESS_DENIED' });
          return;
        }

        io.to(roomId).emit('room:message', {
          roomId,
          passengerId,
          text,
          sentAt: new Date().toISOString(),
        });
        ack?.({ ok: true });
      },
    );

    socket.on('error', (err) => {
      logger.error({ err, socketId: socket.id }, 'Socket.IO client error');
    });

    socket.on('disconnect', (reason) => {
      logger.info({ socketId: socket.id, reason }, 'Socket.IO client disconnected');
    });
  });
}

export function createSocketServer(options: SocketServerOptions): SocketIOServer {
  const { httpServer, corsOrigin, , logger } = options;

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

  registerSocketHandlers(io, logger, journeyService);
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
