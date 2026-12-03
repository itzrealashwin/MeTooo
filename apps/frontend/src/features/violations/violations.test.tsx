import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../../components/layout/AppShell';
import { ApiClientError } from '../../lib/api/client';
import * as accessApi from '../access/access.api';
import { EntryReadyPage } from '../passenger-entry/EntryReadyPage';
import { PassengerEntryProvider } from '../passenger-entry/PassengerEntryProvider';
import { WelcomePage } from '../passenger-entry/WelcomePage';
import { LocationReconnectPage } from '../sessions/LocationReconnectPage';
import { RideAccessReadyPage } from '../sessions/RideAccessReadyPage';
import { SessionLifecycleGate } from '../sessions/SessionLifecycleGate';
import { SessionProvider } from '../sessions/SessionProvider';
import * as sessionsApi from '../sessions/sessions.api';
import { SessionStatusPage } from '../sessions/SessionStatusPage';

function mockGeolocation(latitude: number, longitude: number) {
  Object.defineProperty(navigator, 'geolocation', {
    configurable: true,
    value: {
      getCurrentPosition: (success: PositionCallback) => {
        success({
          coords: {
            latitude,
            longitude,
            accuracy: 15,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
            toJSON: () => ({}),
          },
          timestamp: Date.now(),
          toJSON: () => ({}),
        });
      },
    },
  });
}

beforeEach(() => {
  Object.defineProperty(window, 'isSecureContext', {
    configurable: true,
    value: true,
  });
  Object.defineProperty(navigator, 'permissions', {
    configurable: true,
    value: {
      query: vi.fn().mockResolvedValue({ state: 'granted' }),
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function renderViolationFlow(initialEntries: string[] = ['/entry/next']) {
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
                    <RideAccessReadyPage />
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
                path="/session/suspended"
                element={
                  <SessionLifecycleGate>
                    <SessionStatusPage variant="suspended" />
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

describe('Submodule 1E: Frontend violation warning & suspension UI', () => {
  it('displays strike warning with remaining violation count after outside-Metro failure', async () => {
    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockResolvedValue({
      sessionId: 'sess-warn-1',
      displayName: 'MetroRider',
      status: 'LOCATION_CHECK_PENDING',
      createdAt: '2026-06-01T10:00:00.000Z',
      expiresAt: '2026-06-02T10:00:00.000Z',
    });

    mockGeolocation(19.076, 72.8777);

    vi.spyOn(accessApi, 'verifyPassengerLocation').mockResolvedValue({
      verified: false,
      sessionStatus: 'LOCATION_UNVERIFIED',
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
      violation: {
        recorded: true,
        duplicate: false,
        count: 2,
        maxViolations: 5,
        remainingViolations: 3,
        windowHours: 24,
      },
    });

    const user = userEvent.setup();
    renderViolationFlow(['/entry/next']);

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /enable location/i })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /enable location/i }));

    await waitFor(() => {
      expect(screen.getByText(/Violation recorded \(2 of 5\)/i)).toBeInTheDocument();
      expect(
        screen.getByText(/3 remaining before 24-hour temporary suspension/i),
      ).toBeInTheDocument();
    });
  });

  it('transitions to suspension screen on 5th violation (ACCESS_SUSPENDED) with live suspension details', async () => {
    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockResolvedValue({
      sessionId: 'sess-ban-5',
      displayName: 'MetroRider',
      status: 'LOCATION_UNVERIFIED',
      createdAt: '2026-06-01T10:00:00.000Z',
      expiresAt: '2026-06-02T10:00:00.000Z',
    });

    mockGeolocation(19.076, 72.8777);

    const startedAt = '2026-06-01T10:05:00.000Z';
    const expiresAt = '2026-06-02T10:05:00.000Z';

    vi.spyOn(accessApi, 'verifyPassengerLocation').mockRejectedValue(
      new ApiClientError({
        message: 'Access has been temporarily suspended for 24 hours.',
        statusCode: 403,
        code: 'ACCESS_SUSPENDED',
        details: {
          status: 'SUSPENDED',
          reason: 'MAX_VIOLATIONS_REACHED',
          startedAt,
          expiresAt,
          remainingMs: 24 * 3_600_000,
          remainingViolations: 0,
          serverTime: startedAt,
        },
      }),
    );

    vi.spyOn(sessionsApi, 'getSessionSuspensionStatus').mockResolvedValue({
      suspended: true,
      status: 'ACTIVE',
      banId: 'ban-555',
      reason: 'MAX_VIOLATIONS_REACHED',
      startedAt,
      expiresAt,
      remainingMs: 24 * 3_600_000 - 10_000,
      serverTime: '2026-06-01T10:05:10.000Z',
    });

    const user = userEvent.setup();
    renderViolationFlow(['/verification/reconnect']);

    await waitFor(() => {
      expect(
        screen.getByRole('button', { name: /retry location verification/i }),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /retry location verification/i }));

    await waitFor(() => {
      expect(screen.getByText('Access temporarily suspended')).toBeInTheDocument();
      expect(
        screen.getByText('5 confirmed outside-Metro checks within the violation window'),
      ).toBeInTheDocument();
      expect(screen.getByText(/23h 59m remaining/i)).toBeInTheDocument();
      expect(screen.getByText(/ban-555/i)).toBeInTheDocument();
    });

    // Must not expose a bypass button to reset session while actively suspended
    expect(screen.queryByRole('button', { name: /start fresh entry/i })).not.toBeInTheDocument();
  });

  it('blocks protected routes on browser refresh during active suspension', async () => {
    const startedAt = '2026-06-01T10:00:00.000Z';
    const expiresAt = '2026-06-02T10:00:00.000Z';

    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockRejectedValue(
      new ApiClientError({
        message: 'Session is currently suspended.',
        statusCode: 403,
        code: 'SESSION_SUSPENDED',
        details: {
          banId: 'ban-refresh-1',
          status: 'SUSPENDED',
          reason: 'MAX_VIOLATIONS_REACHED',
          startedAt,
          expiresAt,
          remainingMs: 20 * 3_600_000,
          serverTime: '2026-06-01T14:00:00.000Z',
        },
      }),
    );

    vi.spyOn(sessionsApi, 'getSessionSuspensionStatus').mockResolvedValue({
      suspended: true,
      status: 'ACTIVE',
      banId: 'ban-refresh-1',
      reason: 'MAX_VIOLATIONS_REACHED',
      startedAt,
      expiresAt,
      remainingMs: 20 * 3_600_000,
      serverTime: '2026-06-01T14:00:00.000Z',
    });

    // Simulate passenger trying to load protected /ride route directly after refresh
    renderViolationFlow(['/ride']);

    await waitFor(() => {
      expect(screen.getByText('Access temporarily suspended')).toBeInTheDocument();
      expect(screen.getByText(/20h 0m remaining/i)).toBeInTheDocument();
    });

    expect(screen.queryByText('Metro access authorized')).not.toBeInTheDocument();
  });

  it('transitions to verification when suspension expires and handles network errors safely', async () => {
    const restoreSpy = vi
      .spyOn(sessionsApi, 'restoreAnonymousSession')
      .mockRejectedValueOnce(
        new ApiClientError({
          message: 'Session is currently suspended.',
          statusCode: 403,
          code: 'SESSION_SUSPENDED',
          details: {
            banId: 'ban-exp-1',
            status: 'SUSPENDED',
            reason: 'MAX_VIOLATIONS_REACHED',
            startedAt: '2026-06-01T10:00:00.000Z',
            expiresAt: '2026-06-02T10:00:00.000Z',
            remainingMs: 60_000,
            serverTime: '2026-06-02T09:59:00.000Z',
          },
        }),
      )
      .mockResolvedValueOnce({
        sessionId: 'sess-exp-done',
        displayName: 'ReturnedRider',
        status: 'LOCATION_UNVERIFIED',
        createdAt: '2026-06-01T10:00:00.000Z',
        expiresAt: '2026-06-03T10:00:00.000Z',
      });

    const suspensionStatusSpy = vi
      .spyOn(sessionsApi, 'getSessionSuspensionStatus')
      .mockRejectedValueOnce(
        new ApiClientError({
          message: 'Network error',
          statusCode: 0,
          code: 'NETWORK_ERROR',
        }),
      )
      .mockResolvedValueOnce({
        suspended: false,
        status: 'EXPIRED',
        banId: 'ban-exp-1',
        reason: 'MAX_VIOLATIONS_REACHED',
        startedAt: '2026-06-01T10:00:00.000Z',
        expiresAt: '2026-06-02T10:00:00.000Z',
        remainingMs: 0,
        serverTime: '2026-06-02T10:00:05.000Z',
      });

    const user = userEvent.setup();
    renderViolationFlow(['/session/suspended']);

    await waitFor(() => {
      expect(
        screen.getByText(/Unable to refresh live suspension status right now/i),
      ).toBeInTheDocument();
    });

    // Click Check suspension status -> backend now returns EXPIRED
    await user.click(screen.getByRole('button', { name: /check suspension status/i }));

    await waitFor(() => {
      expect(
        screen.getByText(/Your temporary 24-hour suspension has expired/i),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /continue to verification/i })).toBeInTheDocument();
    });

    // Continue transitions to verification reconnect (NEVER directly to active ride)
    await user.click(screen.getByRole('button', { name: /continue to verification/i }));

    await waitFor(() => {
      expect(screen.getByText('Location check needed')).toBeInTheDocument();
    });

    expect(restoreSpy).toHaveBeenCalledTimes(2);
    expect(suspensionStatusSpy).toHaveBeenCalledTimes(2);
  });
});
