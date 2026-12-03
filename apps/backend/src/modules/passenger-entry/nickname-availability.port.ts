export type NicknameAvailabilityStatus = 'pending_room_context' | 'available' | 'taken';

export interface NicknameAvailabilityResult {
  available: boolean;
  status: NicknameAvailabilityStatus;
}

/**
 * Integration boundary for future room-scoped duplicate nickname verification.
 *
 * Submodule 1A boundary rules:
 * - Never accept or trust a `roomId` supplied by the frontend.
 * - Room-scoped uniqueness will be resolved server-side once physical train matching
 *   establishes a verified active train-room context in subsequent submodules.
 */
export interface NicknameAvailabilityPort {
  checkAvailability(normalizedName: string): Promise<NicknameAvailabilityResult>;
}

export class PendingRoomContextAvailabilityPort implements NicknameAvailabilityPort {
  async checkAvailability(_normalizedName: string): Promise<NicknameAvailabilityResult> {
    return {
      available: true,
      status: 'pending_room_context',
    };
  }
}
