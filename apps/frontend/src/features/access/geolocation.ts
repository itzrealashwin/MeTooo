export type BrowserPermissionState = 'granted' | 'denied' | 'prompt' | 'unsupported';

export type GeolocationAcquisitionErrorCode =
  'INSECURE_CONTEXT' | 'UNSUPPORTED' | 'PERMISSION_DENIED' | 'POSITION_UNAVAILABLE' | 'TIMEOUT';

export class GeolocationAcquisitionError extends Error {
  public readonly code: GeolocationAcquisitionErrorCode;

  constructor(code: GeolocationAcquisitionErrorCode, message: string) {
    super(message);
    this.name = 'GeolocationAcquisitionError';
    this.code = code;
  }
}

export interface AcquiredLocationReading {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
}

export function isGeolocationSupported(): boolean {
  return typeof navigator !== 'undefined' && 'geolocation' in navigator;
}

export function isLocalhostOrigin(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

export function isLocationSecureContext(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  return Boolean(window.isSecureContext || isLocalhostOrigin());
}

export async function queryGeolocationPermission(): Promise<BrowserPermissionState> {
  if (
    typeof navigator === 'undefined' ||
    !('permissions' in navigator) ||
    typeof navigator.permissions?.query !== 'function'
  ) {
    return 'unsupported';
  }

  try {
    const status = await navigator.permissions.query({
      name: 'geolocation' as PermissionName,
    });
    if (status.state === 'granted' || status.state === 'denied' || status.state === 'prompt') {
      return status.state;
    }
    return 'unsupported';
  } catch {
    return 'unsupported';
  }
}

export async function acquireBrowserLocation(options?: {
  timeoutMs?: number;
}): Promise<AcquiredLocationReading> {
  if (!isLocationSecureContext()) {
    throw new GeolocationAcquisitionError(
      'INSECURE_CONTEXT',
      'Location access requires HTTPS (or localhost for local development).',
    );
  }

  if (!isGeolocationSupported()) {
    throw new GeolocationAcquisitionError(
      'UNSUPPORTED',
      'Your browser does not support GPS location services.',
    );
  }

  return new Promise<AcquiredLocationReading>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
          timestamp: position.timestamp || Date.now(),
        });
      },
      (err) => {
        if (err.code === 1) {
          reject(
            new GeolocationAcquisitionError(
              'PERMISSION_DENIED',
              'Location permission was denied. Enable location access in your browser site settings.',
            ),
          );
          return;
        }

        if (err.code === 3) {
          reject(
            new GeolocationAcquisitionError(
              'TIMEOUT',
              'Location request timed out. Please move near a window or retry.',
            ),
          );
          return;
        }

        reject(
          new GeolocationAcquisitionError(
            'POSITION_UNAVAILABLE',
            'Current GPS position is unavailable right now.',
          ),
        );
      },
      {
        enableHighAccuracy: true,
        timeout: options?.timeoutMs ?? 12_000,
        maximumAge: 0,
      },
    );
  });
}
