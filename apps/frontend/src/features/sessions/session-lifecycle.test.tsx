import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../../components/layout/AppShell';
import { ApiClientError } from '../../lib/api/client';
import { EntryReadyPage } from '../passenger-entry/EntryReadyPage';
import { PassengerEntryProvider } from '../passenger-entry/PassengerEntryProvider';
import { WelcomePage } from '../passenger-entry/WelcomePage';
import { LocationReconnectPage } from './LocationReconnectPage';
import { RideAccessReadyPage } from './RideAccessReadyPage';
import { SessionLifecycleGate } from './SessionLifecycleGate';
import { SessionProvider } from './SessionProvider';
import * as sessionsApi from './sessions.api';
import { SessionStatusPage } from './SessionStatusPage';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function renderLifecycleApp(initialEntries: string[] = ['/'], heartbeatIntervalMs = 5_000) {
  return render(
    <SessionProvider heartbeatIntervalMs={heartbeatIntervalMs}>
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

describe('Frontend Session Lifecycle, Restoration, Heartbeat & Logout (Submodule 1C)', () => {
  it('shows initial loading screen and restores LOCATION_CHECK_PENDING session to verification flow', async () => {
    let resolveRestore!: (value: sessionsApi.AnonymousPassengerSession) => void;
    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRestore = resolve;
        }),
    );

    renderLifecycleApp(['/']);
    expect(screen.getByText('Checking ride session')).toBeInTheDocument();

    resolveRestore({
      sessionId: 'sess-restored-1',
      displayName: 'MetroExplorer',
      status: 'LOCATION_CHECK_PENDING',
      createdAt: '2026-06-01T10:00:00.000Z',
      expiresAt: '2026-06-01T14:00:00.000Z',
    });

    await waitFor(() => {
      expect(screen.getByText('Anonymous session created')).toBeInTheDocument();
    });
    expect(screen.getByText('MetroExplorer')).toBeInTheDocument();
  });

  it('redirects each restored status to its proper screen and blocks /ride for unverified users', async () => {
    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockResolvedValueOnce({
      sessionId: 'sess-unverified',
      displayName: 'RiderOne',
      status: 'LOCATION_UNVERIFIED',
      createdAt: '2026-06-01T10:00:00.000Z',
      expiresAt: '2026-06-01T14:00:00.000Z',
    });

    const { unmount } = renderLifecycleApp(['/ride']);
    await waitFor(() => {
      expect(screen.getByText('Location check needed')).toBeInTheDocument();
    });
    unmount();

    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockResolvedValueOnce({
      sessionId: 'sess-active',
      displayName: 'RiderActive',
      status: 'ACTIVE',
      createdAt: '2026-06-01T10:00:00.000Z',
      expiresAt: '2026-06-01T14:00:00.000Z',
    });
    const activeView = renderLifecycleApp(['/']);
    await waitFor(() => {
      expect(screen.getByText('Metro access authorized')).toBeInTheDocument();
    });
    activeView.unmount();

    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockRejectedValueOnce(
      new ApiClientError({
        message: 'Session has expired.',
        statusCode: 401,
        code: 'SESSION_EXPIRED',
      }),
    );
    const expiredView = renderLifecycleApp(['/']);
    await waitFor(() => {
      expect(screen.getByText('Session expired')).toBeInTheDocument();
    });
    expiredView.unmount();

    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockRejectedValueOnce(
      new ApiClientError({
        message: 'Session has been revoked.',
        statusCode: 401,
        code: 'SESSION_REVOKED',
      }),
    );
    const revokedView = renderLifecycleApp(['/']);
    await waitFor(() => {
      expect(screen.getByText('Access revoked')).toBeInTheDocument();
    });
    revokedView.unmount();

    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockRejectedValueOnce(
      new ApiClientError({
        message: 'Session is currently suspended.',
        statusCode: 403,
        code: 'SESSION_SUSPENDED',
      }),
    );
    renderLifecycleApp(['/']);
    await waitFor(() => {
      expect(screen.getByText('Access temporarily suspended')).toBeInTheDocument();
    });
  });

  it('schedules single non-overlapping heartbeat loop and preserves session on temporary network error', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockResolvedValue({
      sessionId: 'sess-hb-1',
      displayName: 'Commuter',
      status: 'ACTIVE',
      createdAt: '2026-06-01T10:00:00.000Z',
      expiresAt: '2026-06-01T14:00:00.000Z',
    });

    const hbSpy = vi
      .spyOn(sessionsApi, 'sendSessionHeartbeat')
      .mockRejectedValueOnce(
        new ApiClientError({
          message: 'Unable to reach Metooo backend service',
          statusCode: 0,
          code: 'NETWORK_ERROR',
        }),
      )
      .mockResolvedValue({
        sessionId: 'sess-hb-1',
        displayName: 'Commuter',
        status: 'ACTIVE',
        createdAt: '2026-06-01T10:00:00.000Z',
        expiresAt: '2026-06-01T14:00:00.000Z',
        lastActivityAt: '2026-06-01T10:01:00.000Z',
        serverTime: '2026-06-01T10:01:00.000Z',
      });

    renderLifecycleApp(['/ride'], 5_000);

    await waitFor(() => {
      expect(screen.getByText('Metro access authorized')).toBeInTheDocument();
    });

    // Advance 5000ms -> 1st heartbeat fails due to temporary network outage, session stays active
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_050);
    });
    expect(hbSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Metro access authorized')).toBeInTheDocument();

    // Advance backoff window (~2500ms) -> 2nd heartbeat succeeds
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_600);
    });
    expect(hbSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByText('Metro access authorized')).toBeInTheDocument();
  });

  it('transitions to expired screen when heartbeat confirms SESSION_EXPIRED', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockResolvedValue({
      sessionId: 'sess-exp-1',
      displayName: 'Commuter',
      status: 'ACTIVE',
      createdAt: '2026-06-01T10:00:00.000Z',
      expiresAt: '2026-06-01T14:00:00.000Z',
    });

    vi.spyOn(sessionsApi, 'sendSessionHeartbeat').mockRejectedValueOnce(
      new ApiClientError({
        message: 'Session has expired.',
        statusCode: 401,
        code: 'SESSION_EXPIRED',
      }),
    );

    renderLifecycleApp(['/ride'], 5_000);

    await waitFor(() => {
      expect(screen.getByText('Metro access authorized')).toBeInTheDocument();
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_050);
    });

    await waitFor(() => {
      expect(screen.getByText('Session expired')).toBeInTheDocument();
    });
  });

  it('logs out cleanly and discards stale in-flight heartbeat responses after logout', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });

    vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockResolvedValue({
      sessionId: 'sess-logout-1',
      displayName: 'Commuter',
      status: 'ACTIVE',
      createdAt: '2026-06-01T10:00:00.000Z',
      expiresAt: '2026-06-01T14:00:00.000Z',
    });

    let resolveInFlightHb!: (val: sessionsApi.HeartbeatSessionResponse) => void;
    vi.spyOn(sessionsApi, 'sendSessionHeartbeat').mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveInFlightHb = resolve;
        }),
    );

    const logoutSpy = vi
      .spyOn(sessionsApi, 'logoutAnonymousSession')
      .mockResolvedValue({ loggedOut: true });

    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderLifecycleApp(['/ride'], 5_000);

    await waitFor(() => {
      expect(screen.getByText('Metro access authorized')).toBeInTheDocument();
    });

    // Trigger in-flight heartbeat
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5_050);
    });

    // User clicks Log out before heartbeat finishes
    await user.click(screen.getByRole('button', { name: /log out/i }));

    await waitFor(() => {
      expect(screen.getByText('Welcome aboard Pune Metro')).toBeInTheDocument();
    });
    expect(logoutSpy).toHaveBeenCalledTimes(1);

    // Late heartbeat resolves after logout: must NOT overwrite logged-out NEW state
    await act(async () => {
      resolveInFlightHb({
        sessionId: 'sess-logout-1',
        displayName: 'Commuter',
        status: 'ACTIVE',
        createdAt: '2026-06-01T10:00:00.000Z',
        expiresAt: '2026-06-01T14:00:00.000Z',
        lastActivityAt: '2026-06-01T10:01:00.000Z',
        serverTime: '2026-06-01T10:01:00.000Z',
      });
    });

    expect(screen.getByText('Welcome aboard Pune Metro')).toBeInTheDocument();
  });
});
