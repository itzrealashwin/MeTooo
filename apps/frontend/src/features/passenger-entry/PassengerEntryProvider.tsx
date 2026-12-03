import { useState, type ReactNode } from 'react';
import { PassengerEntryContext, type PassengerEntryDraft } from './passenger-entry-context';

export interface PassengerEntryProviderProps {
  children: ReactNode;
}

/**
 * Keeps the validated passenger display name strictly in memory for the current
 * navigation flow before Submodule 1B creates an anonymous session.
 * Never persists credentials or names to localStorage or sessionStorage.
 */
export function PassengerEntryProvider({ children }: PassengerEntryProviderProps) {
  const [entry, setEntryState] = useState<PassengerEntryDraft | null>(null);

  const setEntry = (draft: PassengerEntryDraft): void => {
    setEntryState(draft);
  };

  const clearEntry = (): void => {
    setEntryState(null);
  };

  return (
    <PassengerEntryContext.Provider value={{ entry, setEntry, clearEntry }}>
      {children}
    </PassengerEntryContext.Provider>
  );
}
