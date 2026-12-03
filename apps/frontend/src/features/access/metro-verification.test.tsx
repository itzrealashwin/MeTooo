import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../../components/layout/AppShell';
import { EntryReadyPage } from '../passenger-entry/EntryReadyPage';
import { PassengerEntryProvider } from '../passenger-entry/PassengerEntryProvider';
import { WelcomePage } from '../passenger-entry/WelcomePage';
import { LocationReconnectPage } from '../sessions/LocationReconnectPage';
import { RideAccessReadyPage } from '../sessions/RideAccessReadyPage';
import { SessionLifecycleGate } from '../sessions/SessionLifecycleGate';
import { SessionProvider } from '../sessions/SessionProvider';
import * as sessionsApi from '../sessions/sessions.api';
import { SessionStatusPage } from '../sessions/SessionStatusPage';
import * as accessApi from './access.api';

function mockGeolocation(impl: {
  getCurrentPosition: (
    success: PositionCallback,
    error?: PositionErrorCallback,
    options?: PositionOptions,
  ) => void;
}) {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: impl,
  });
}

function mockPermissions(state: PermissionState) {
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: {
      query: vi.fn().mockResolvedValue({ state }),
    },
  });
}

beforeEach(() => {
  Object.defineProperty(window, 'isSecureContext', {
    configurable: true,
    value: true,
  });
  mockPermissions('prompt');
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function renderAccessFlow(
  initialEntries: string[] = ['/entry/next'],
  options?: { locationCheckIntervalMs?: number; locationStaleAfterMs?: number },
) {
  return render(
    <SessionProvider heartbeatIntervalMs={300_000}>
      <PassengerEntryProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <AppShell>
            <Routes>
              <Route
                path="/"
                element={
                  <SessionLifecycleGate>
                    <WelcomePage />
                  </SessionLifecycleGate>
                }
              />
              <Route
                path="/entry/next"
                element={
                  <SessionLifecycleGate>
                    <EntryReadyPage />
                  </SessionLifecycleGate>
                }
              />
              <Route
                path="/verification/reconnect"
                element={
                  <SessionLifecycleGate>
                    <LocationReconnectPage />
                  </SessionLifecycleGate>
                }
              />
              <Route
                path="/ride"
                element={
                  <SessionLifecycleGate>
                    <RideAccessReadyPage
                      locationCheckIntervalMs={options?.locationCheckIntervalMs ?? 60_000}
                      locationStaleAfterMs={options?.locationStaleAfterMs ?? 60_000}
                    />
                  </SessionLifecycleGate>
                }
              />
              <Route
                path="/session/revoked"
                element={
                  <SessionLifecycleGate>
                    <SessionStatusPage variant="revoked" />
                  </SessionLifecycleGate>
                }
              />
              <Route
                path="/session/expired"
                element={
                  <SessionLifecycleGate>
                    <SessionStatusPage variant="expired" />
                  </SessionLifecycleGate>
                }
              />
            </Routes>
          </AppShell>
        </MemoryRouter>
      </PassengerEntryProvider>
    </SessionProvider>,
  );
}

describe('Metro Presence & GPS Verification UI (Submodule 1D)', () => {
  const pendingSession: sessionsApi.AnonymousPassengerSession = {
    sessionId: 'sess-loc-1',
    displayName: 'MetroRider',
    status: 'LOCATION_CHECK_PENDING',
    createdAt: '2026-06-01T10:00:00.000Z',
    expiresAt: '2026-06-01T14:00:00.000Z',
  };

  it('shows explanation and requests GPS only after explicit Enable Location click, then verifies station', async () => {
    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockResolvedValue(pendingSession);

    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: {
          latitude: 18.5312,
          longitude: 73.854,
          accuracy: 20,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: Date.now(),
        toJSON: () => ({}),
      });
    });
    mockGeolocation({ getCurrentPosition });

    const verifySpy = vi.spyOn(accessApi, 'verifyPassengerLocation').mockResolvedValue({
      verified: true,
      sessionStatus: 'ACTIVE',
      verificationType: 'STATION',
      reasonCode: 'WITHIN_STATION_GEOFENCE',
      stationId: 'purple-shivaji-nagar',
      stationName: 'Shivaji Nagar',
      lineId: 'PURPLE',
      lastVerifiedAt: '2026-06-01T10:01:00.000Z',
      graceStartedAt: null,
      graceExpiresAt: null,
      requiredSuccessCount: 1,
      consecutiveSuccessCount: 1,
    });

    const user = userEvent.setup();
    renderAccessFlow();

    expect(await screen.findByText('Why Metooo needs location')).toBeInTheDocument();
    // Never triggered automatically on mount
    expect(getCurrentPosition).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /enable location/i }));

    await waitFor(() => {
      expect(screen.getByText('Metro access authorized')).toBeInTheDocument();
    });
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);
    expect(verifySpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Metro station verified at Shivaji Nagar.')).toBeInTheDocument();
    expect(screen.getByText('PURPLE LINE')).toBeInTheDocument();
  });

  it('shows route corridor verification label when verified along track corridor', async () => {
    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockResolvedValue(pendingSession);
    mockGeolocation({
      getCurrentPosition: (success) =>
        success({
          coords: {
            latitude: 18.51,
            longitude: 73.82,
            accuracy: 25,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
            toJSON: () => ({}),
          },
          timestamp: Date.now(),
          toJSON: () => ({}),
        }),
    });

    vi.spyOn(accessApi, 'verifyPassengerLocation').mockResolvedValue({
      verified: true,
      sessionStatus: 'ACTIVE',
      verificationType: 'ROUTE_CORRIDOR',
      reasonCode: 'WITHIN_ROUTE_CORRIDOR',
      stationId: null,
      stationName: null,
      lineId: 'AQUA',
      lastVerifiedAt: '2026-06-01T10:01:00.000Z',
      graceStartedAt: null,
      graceExpiresAt: null,
      requiredSuccessCount: 1,
      consecutiveSuccessCount: 1,
    });

    const user = userEvent.setup();
    renderAccessFlow();

    await user.click(await screen.findByRole('button', { name: /enable location/i }));

    await waitFor(() => {
      expect(screen.getByText('Route corridor verified on Pune Metro.')).toBeInTheDocument();
    });
    expect(screen.getByText('AQUA LINE')).toBeInTheDocument();
  });

  it('handles permission denied, GPS unavailable, timeout, and prevents duplicate in-flight requests', async () => {
    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockResolvedValue(pendingSession);
    vi.spyOn(accessApi, 'reportLocationLost').mockImplementation(async (reason) => ({
      sessionStatus: 'LOCATION_UNVERIFIED',
      reasonCode:
        reason === 'PERMISSION_DENIED'
          ? 'GPS_PERMISSION_DENIED'
          : reason === 'TIMEOUT'
            ? 'GPS_TIMEOUT'
            : 'GPS_UNAVAILABLE',
      graceStartedAt: null,
      graceExpiresAt: null,
    }));

    let triggerPosition!: () => void;
    const getCurrentPosition = vi
      .fn()
      // 1st click: pending to verify duplicate click prevention & loading UI
      .mockImplementationOnce((success: PositionCallback) => {
        triggerPosition = () =>
          success({
            coords: {
              latitude: 18.5312,
              longitude: 73.854,
              accuracy: 25,
              altitude: null,
              altitudeAccuracy: null,
              heading: null,
              speed: null,
              toJSON: () => ({}),
            },
            timestamp: Date.now(),
            toJSON: () => ({}),
          });
      })
      // 2nd click: PERMISSION_DENIED
      .mockImplementationOnce((_s: PositionCallback, error: PositionErrorCallback) => {
        error({
          code: 1,
          message: 'Denied',
          PERMISSION_DENIED: 1,
          POSITION_UNAVAILABLE: 2,
          TIMEOUT: 3,
        });
      })
      // 3rd click: POSITION_UNAVAILABLE
      .mockImplementationOnce((_s: PositionCallback, error: PositionErrorCallback) => {
        error({
          code: 2,
          message: 'Unavailable',
          PERMISSION_DENIED: 1,
          POSITION_UNAVAILABLE: 2,
          TIMEOUT: 3,
        });
      })
      // 4th click: TIMEOUT
      .mockImplementationOnce((_s: PositionCallback, error: PositionErrorCallback) => {
        error({
          code: 3,
          message: 'Timeout',
          PERMISSION_DENIED: 1,
          POSITION_UNAVAILABLE: 2,
          TIMEOUT: 3,
        });
      });

    mockGeolocation({ getCurrentPosition });
    vi.spyOn(accessApi, 'verifyPassengerLocation').mockResolvedValue({
      verified: false,
      sessionStatus: 'LOCATION_UNVERIFIED',
      verificationType: 'NONE',
      reasonCode: 'LOCATION_TOO_INACCURATE',
      stationId: null,
      stationName: null,
      lineId: null,
      lastVerifiedAt: null,
      graceStartedAt: null,
      graceExpiresAt: null,
      requiredSuccessCount: 1,
      consecutiveSuccessCount: 0,
    });

    const user = userEvent.setup();
    renderAccessFlow();

    const enableBtn = await screen.findByRole('button', { name: /enable location/i });
    await user.click(enableBtn);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /getting gps location/i })).toBeDisabled();
    });
    expect(getCurrentPosition).toHaveBeenCalledTimes(1);

    await act(async () => {
      triggerPosition();
    });
    expect(await screen.findByText(/gps accuracy is currently too coarse/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /retry location verification/i }));
    expect(await screen.findByText(/location permission was denied/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /retry location verification/i }));
    expect(await screen.findByText(/current gps position is unavailable/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /retry location verification/i }));
    expect(await screen.findByText(/location request timed out/i)).toBeInTheDocument();
  });

  it('transitions to access revoked screen when location is outside approved Metro area', async () => {
    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockResolvedValue(pendingSession);
    mockGeolocation({
      getCurrentPosition: (success) =>
        success({
          coords: {
            latitude: 19.076,
            longitude: 72.8777,
            accuracy: 20,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
            toJSON: () => ({}),
          },
          timestamp: Date.now(),
          toJSON: () => ({}),
        }),
    });

    vi.spyOn(accessApi, 'verifyPassengerLocation').mockResolvedValue({
      verified: false,
      sessionStatus: 'ACCESS_REVOKED',
      verificationType: 'NONE',
      reasonCode: 'OUTSIDE_APPROVED_AREA',
      stationId: null,
      stationName: null,
      lineId: null,
      lastVerifiedAt: null,
      graceStartedAt: null,
      graceExpiresAt: null,
      requiredSuccessCount: 1,
      consecutiveSuccessCount: 0,
    });

    const user = userEvent.setup();
    renderAccessFlow();

    await user.click(await screen.findByRole('button', { name: /enable location/i }));

    await waitFor(() => {
      expect(screen.getByText('Access revoked')).toBeInTheDocument();
    });
  });

  it('handles temporary GPS loss, grace period UI, and re-verification on browser resume', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockResolvedValue({
      sessionId: 'sess-active-1',
      displayName: 'MetroRider',
      status: 'ACTIVE',
      createdAt: '2026-06-01T10:00:00.000Z',
      expiresAt: '2026-06-01T14:00:00.000Z',
      verification: {
        lineId: 'PURPLE',
        stationId: 'purple-shivaji-nagar',
        stationName: 'Shivaji Nagar',
        lastVerifiedAt: new Date(Date.now() - 65_000).toISOString(),
        graceStartedAt: null,
        graceExpiresAt: null,
      },
    });

    const getCurrentPosition = vi
      .fn()
      // 1st periodic check fails -> stale exceeded (>60s) -> LOCATION_UNVERIFIED + grace UI
      .mockImplementationOnce((_s: PositionCallback, error: PositionErrorCallback) => {
        error({
          code: 2,
          message: 'Tunnel',
          PERMISSION_DENIED: 1,
          POSITION_UNAVAILABLE: 2,
          TIMEOUT: 3,
        });
      });
    mockGeolocation({ getCurrentPosition });

    vi.spyOn(accessApi, 'reportLocationLost').mockResolvedValue({
      sessionStatus: 'LOCATION_UNVERIFIED',
      reasonCode: 'GPS_STALE_LOST',
      graceStartedAt: '2026-06-01T10:01:05.000Z',
      graceExpiresAt: '2026-06-01T10:03:05.000Z',
    });

    renderAccessFlow(['/ride'], {
      locationCheckIntervalMs: 5_000,
      locationStaleAfterMs: 60_000,
    });

    expect(await screen.findByText('Metro access authorized')).toBeInTheDocument();

    // Advance timer to trigger periodic check -> transitions to Grace Period UI
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_100);
    });

    await waitFor(() => {
      expect(screen.getByText('Location check needed')).toBeInTheDocument();
      expect(screen.getByText('Grace period active')).toBeInTheDocument();
    });
  });

  it('triggers location re-verification when browser resumes from hidden visibility state', async () => {
    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockResolvedValue({
      sessionId: 'sess-resume-1',
      displayName: 'MetroRider',
      status: 'ACTIVE',
      createdAt: '2026-06-01T10:00:00.000Z',
      expiresAt: '2026-06-01T14:00:00.000Z',
      verification: {
        lineId: 'PURPLE',
        stationId: 'purple-shivaji-nagar',
        stationName: 'Shivaji Nagar',
        lastVerifiedAt: new Date().toISOString(),
        graceStartedAt: null,
        graceExpiresAt: null,
      },
    });

    const getCurrentPosition = vi.fn((success: PositionCallback) => {
      success({
        coords: {
          latitude: 18.5312,
          longitude: 73.854,
          accuracy: 20,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => ({}),
        },
        timestamp: Date.now(),
        toJSON: () => ({}),
      });
    });
    mockGeolocation({ getCurrentPosition });

    const verifySpy = vi.spyOn(accessApi, 'verifyPassengerLocation').mockResolvedValue({
      verified: true,
      sessionStatus: 'ACTIVE',
      verificationType: 'STATION',
      reasonCode: 'WITHIN_STATION_GEOFENCE',
      stationId: 'purple-shivaji-nagar',
      stationName: 'Shivaji Nagar',
      lineId: 'PURPLE',
      lastVerifiedAt: new Date().toISOString(),
      graceStartedAt: null,
      graceExpiresAt: null,
      requiredSuccessCount: 1,
      consecutiveSuccessCount: 1,
    });

    renderAccessFlow(['/ride'], { locationCheckIntervalMs: 60_000 });
    expect(await screen.findByText('Metro access authorized')).toBeInTheDocument();

    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await waitFor(() => {
      expect(verifySpy).toHaveBeenCalledTimes(1);
    });
  });
});
