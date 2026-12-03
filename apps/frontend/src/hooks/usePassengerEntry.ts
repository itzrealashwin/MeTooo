import { useContext } from 'react';
import {
  PassengerEntryContext,
  type PassengerEntryContextValue,
} from '../features/passenger-entry/passenger-entry-context';

export function usePassengerEntry(): PassengerEntryContextValue {
  const context = useContext(PassengerEntryContext);
  if (!context) {
    throw new Error('usePassengerEntry must be used within a PassengerEntryProvider');
  }
  return context;
}
