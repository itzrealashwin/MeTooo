import { io, type Socket } from 'socket.io-client';
import { env } from '../../config/env';
import type { JourneyRecord } from '../../types/journey';

export interface RoomMembershipChangedPayload {
  action: 'JOINED' | 'PAUSED' | 'LEFT';
  roomId: string;
  journeyId: string;
  legIndex: number;
  reason: string;
}

export function getSocketOrigin(apiBaseUrl: string = env.VITE_API_BASE_URL): string {
  try {
    return new URL(apiBaseUrl).origin;
  } catch {
    return 'http://localhost:4000';
  }
}

export function subscribeToJourneyEvents(options: {
  passengerId: string;
  onJourneyUpdated: (journey: JourneyRecord) => void;
  onRoomMembershipChanged: (payload: RoomMembershipChangedPayload) => void;
}): () => void {
  const socket: Socket = io(getSocketOrigin(), {
    transports: ['websocket', 'polling'],
    auth: {
      passengerId: options.passengerId,
    },
  });

  socket.on('journey:updated', options.onJourneyUpdated);
  socket.on('room:membership_changed', options.onRoomMembershipChanged);

  return () => {
    socket.off('journey:updated', options.onJourneyUpdated);
    socket.off('room:membership_changed', options.onRoomMembershipChanged);
    socket.disconnect();
  };
}
