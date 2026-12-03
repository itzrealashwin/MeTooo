import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../../components/layout/AppShell';
import { ApiClientError } from '../../lib/api/client';
import { EntryReadyPage } from './EntryReadyPage';
import * as passengerEntryApi from './passenger-entry.api';
import { PassengerEntryProvider } from './PassengerEntryProvider';
import { WelcomePage } from './WelcomePage';

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  sessionStorage.clear();
});

function renderPassengerFlow(initialEntries: string[] = ['/']) {
  return render(
    <PassengerEntryProvider>
      <MemoryRouter initialEntries={initialEntries}>
        <AppShell>
          <Routes>
            <Route path="/" element={<WelcomePage />} />
            <Route path="/entry/next" element={<EntryReadyPage />} />
          </Routes>
        </AppShell>
      </MemoryRouter>
    </PassengerEntryProvider>,
  );
}

describe('Passenger Entry WelcomePage (Submodule 1A)', () => {
  it('renders branding, welcome heading, description, display name input, and Continue button', () => {
    renderPassengerFlow();

    expect(screen.getByText('Metooo')).toBeInTheDocument();
    expect(screen.getByText('Welcome aboard Pune Metro')).toBeInTheDocument();
    expect(screen.getByLabelText('Display name')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /continue/i })).toBeInTheDocument();
  });

  it('displays frontend validation messages without calling the backend for invalid input', async () => {
    const apiSpy = vi.spyOn(passengerEntryApi, 'validatePassengerDisplayName');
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

  it('submits valid name to backend, stores in memory only, and navigates to next step', async () => {
    const apiSpy = vi.spyOn(passengerEntryApi, 'validatePassengerDisplayName').mockResolvedValue({
      displayName: 'Rohan Deshmukh',
      normalizedName: 'rohan deshmukh',
      isValid: true,
      availabilityStatus: 'pending_room_context',
    });

    const user = userEvent.setup();
    renderPassengerFlow();

    await user.type(screen.getByLabelText('Display name'), '  Rohan Deshmukh  ');
    await user.click(screen.getByRole('button', { name: /continue/i }));

    await waitFor(() => {
      expect(screen.getByText('Display name ready')).toBeInTheDocument();
    });

    expect(apiSpy).toHaveBeenCalledWith('Rohan Deshmukh');
    expect(screen.getByText('Rohan Deshmukh')).toBeInTheDocument();
    expect(screen.getByText('rohan deshmukh')).toBeInTheDocument();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('shows user-friendly message when backend validation or network fails', async () => {
    vi.spyOn(passengerEntryApi, 'validatePassengerDisplayName').mockRejectedValueOnce(
      new ApiClientError({
        message: 'That display name includes a reserved or prohibited term. Please choose another.',
        statusCode: 400,
        code: 'DISPLAY_NAME_PROHIBITED_TERM',
      }),
    );

    const user = userEvent.setup();
    renderPassengerFlow();

    await user.type(screen.getByLabelText('Display name'), 'Commuter One');
    await user.click(screen.getByRole('button', { name: /continue/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(/reserved or prohibited term/i);
    });

    vi.spyOn(passengerEntryApi, 'validatePassengerDisplayName').mockRejectedValueOnce(
      new ApiClientError({
        message: 'Unable to reach Metooo backend service',
        statusCode: 0,
        code: 'NETWORK_ERROR',
      }),
    );

    await user.click(screen.getByRole('button', { name: /continue/i }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Unable to reach Metooo right now. Check your connection and try again.',
      );
    });
  });

  it('redirects direct access to /entry/next back to / when no validated name exists', async () => {
    renderPassengerFlow(['/entry/next']);

    await waitFor(() => {
      expect(screen.getByText('Welcome aboard Pune Metro')).toBeInTheDocument();
    });
  });
});
