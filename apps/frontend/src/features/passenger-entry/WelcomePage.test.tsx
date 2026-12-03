import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../../components/layout/AppShell';
import { ApiClientError, apiClient } from '../../lib/api/client';
import * as sessionsApi from '../sessions/sessions.api';
import { SessionProvider } from '../sessions/SessionProvider';
import { EntryReadyPage } from './EntryReadyPage';
import { PassengerEntryProvider } from './PassengerEntryProvider';
import { WelcomePage } from './WelcomePage';

beforeEach(() => {
  vi.spyOn(sessionsApi, 'restoreAnonymousSession').mockRejectedValue(
    new ApiClientError({
      message: 'Session cookie is missing.',
      statusCode: 401,
      code: 'SESSION_MISSING',
    }),
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

function renderPassengerFlow(initialEntries: string[] = ['/']) {
  return render(
    <SessionProvider>
      <PassengerEntryProvider>
        <MemoryRouter initialEntries={initialEntries}>
          <AppShell>
            <Routes>
              <Route path="/" element={<WelcomePage />} />
              <Route path="/entry/next" element={<EntryReadyPage />} />
            </Routes>
          </AppShell>
        </MemoryRouter>
      </PassengerEntryProvider>
    </SessionProvider>,
  );
}

describe('Passenger Entry & Session Creation Flow (Submodule 1A + 1B)', () => {
  it('configures API client with credentials enabled for HttpOnly cookies', () => {
    expect(apiClient.defaults.withCredentials).toBe(true);
  });

  it('renders branding, welcome heading, display name input, and Continue button', async () => {
    renderPassengerFlow();

    expect(await screen.findByText('Welcome aboard Pune Metro')).toBeInTheDocument();
    expect(screen.getByText('Metooo')).toBeInTheDocument();
    expect(screen.getByLabelText('Display name')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continue/i })).toBeInTheDocument();
  });

  it('displays frontend validation messages without calling the backend for invalid input', async () => {
    const apiSpy = vi.spyOn(sessionsApi, 'createAnonymousSession');
    const user = userEvent.setup();
    renderPassengerFlow();

    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Please enter a display name to continue.');

    const input = screen.getByLabelText('Display name');
    await user.type(input, 'Ab');
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Display name must be at least 3 characters.',
    );

    await user.clear(input);
    await user.type(input, 'Aarav123');
    await user.click(screen.getByRole('button', { name: /continue/i }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Display name can only include letters and spaces.',
    );

    expect(apiSpy).not.toHaveBeenCalled();
  });

  it('creates anonymous session via POST /sessions, avoids browser storage, and navigates next', async () => {
    const apiSpy = vi.spyOn(sessionsApi, 'createAnonymousSession').mockResolvedValue({
      sessionId: 'sess-1111-2222-3333',
      displayName: 'Rohan Deshmukh',
      status: 'LOCATION_CHECK_PENDING',
      createdAt: '2026-06-01T10:00:00.000Z',
      expiresAt: '2026-06-01T14:00:00.000Z',
    });

    const user = userEvent.setup();
    renderPassengerFlow();

    await user.type(screen.getByLabelText('Display name'), '  Rohan Deshmukh  ');
    await user.click(screen.getByRole('button', { name: /continue/i }));

    await waitFor(() => {
      expect(screen.getByText('Anonymous session created')).toBeInTheDocument();
    });

    expect(apiSpy).toHaveBeenCalledTimes(1);
    expect(apiSpy.mock.calls[0]?.[0]).toBe('Rohan Deshmukh');
    expect(apiSpy.mock.calls[0]?.[1]).toBeTruthy();

    expect(screen.getByText('Rohan Deshmukh')).toBeInTheDocument();
    expect(screen.getByText('sess-1111-2222-3333')).toBeInTheDocument();
    expect(screen.getByText('LOCATION_CHECK_PENDING')).toBeInTheDocument();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('shows friendly error on failed session creation and reuses Idempotency-Key on retry', async () => {
    const apiSpy = vi
      .spyOn(sessionsApi, 'createAnonymousSession')
      .mockRejectedValueOnce(
        new ApiClientError({
          message: 'Unable to reach Metooo backend service',
          statusCode: 0,
          code: 'NETWORK_ERROR',
        }),
      )
      .mockResolvedValueOnce({
        sessionId: 'sess-retry-0001',
        displayName: 'Commuter One',
        status: 'LOCATION_CHECK_PENDING',
        createdAt: '2026-06-01T10:00:00.000Z',
        expiresAt: '2026-06-01T14:00:00.000Z',
      });

    const user = userEvent.setup();
    renderPassengerFlow();

    await user.type(screen.getByLabelText('Display name'), 'Commuter One');
    await user.click(screen.getByRole('button', { name: /continue/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Unable to reach Metooo right now. Check your connection and try again.',
      );
    });

    await user.click(screen.getByRole('button', { name: /continue/i }));

    await waitFor(() => {
      expect(screen.getByText('Anonymous session created')).toBeInTheDocument();
    });

    expect(apiSpy).toHaveBeenCalledTimes(2);
    expect(apiSpy.mock.calls[0]?.[1]).toBe(apiSpy.mock.calls[1]?.[1]);
  });

  it('redirects direct access to /entry/next back to / when no active session exists', async () => {
    renderPassengerFlow(['/entry/next']);

    await waitFor(() => {
      expect(screen.getByText('Welcome aboard Pune Metro')).toBeInTheDocument();
    });
  });

  it('generates an idempotency key even when crypto.randomUUID is unavailable on plain HTTP LAN', async () => {
    const originalRandomUUID = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', {
      configurable: true,
      value: undefined,
    });

    try {
      const apiSpy = vi.spyOn(sessionsApi, 'createAnonymousSession').mockResolvedValue({
        sessionId: 'sess-lan-0001',
        displayName: 'LanRider',
        status: 'LOCATION_CHECK_PENDING',
        createdAt: '2026-06-01T10:00:00.000Z',
        expiresAt: '2026-06-01T14:00:00.000Z',
      });

      const user = userEvent.setup();
      renderPassengerFlow();

      await user.type(await screen.findByLabelText('Display name'), 'LanRider');
      await user.click(screen.getByRole('button', { name: /continue/i }));

      await waitFor(() => {
        expect(screen.getByText('Anonymous session created')).toBeInTheDocument();
      });
      expect(apiSpy).toHaveBeenCalledTimes(1);
      expect(apiSpy.mock.calls[0]?.[1]).toMatch(/^[0-9a-f-]{36}$/i);
    } finally {
      Object.defineProperty(crypto, 'randomUUID', {
        configurable: true,
        value: originalRandomUUID,
      });
    }
  });
});
