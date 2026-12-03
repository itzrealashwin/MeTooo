import { createContext } from 'react';

export interface PassengerEntryDraft {
  displayName: string;
  normalizedName: string;
  availabilityStatus: 'pending_room_context' | 'available' | 'taken';
}

export interface PassengerEntryContextValue {
  entry: PassengerEntryDraft | null;
  setEntry: (draft: PassengerEntryDraft) => void;
  clearEntry: () => void;
}

export const PassengerEntryContext = createContext<PassengerEntryContextValue | null>(null);
