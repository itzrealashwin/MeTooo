const PASSENGER_ID_KEY = 'metooo_passenger_id';

function generatePassengerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `psg_${crypto.randomUUID()}`;
  }
  return `psg_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
}

export interface PassengerSession {
  passengerId: string;
  isMetroVerified: boolean;
}

export function getPassengerSession(): PassengerSession {
  if (typeof window === 'undefined') {
    return { passengerId: 'psg_ssr', isMetroVerified: true };
  }

  let passengerId = window.localStorage.getItem(PASSENGER_ID_KEY);
  if (!passengerId) {
    passengerId = generatePassengerId();
    window.localStorage.setItem(PASSENGER_ID_KEY, passengerId);
  }

  return {
    passengerId,
    isMetroVerified: true,
  };
}
