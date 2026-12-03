import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import * as healthApi from '../../lib/api/health';
import { HomePage } from './HomePage';

afterEach(() => {
  vi.restoreAllMocks();
});

function renderHomePage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <HomePage />
    </QueryClientProvider>,
  );
}

describe('Metooo frontend foundation', () => {
  it('renders the application shell and Metooo branding', () => {
    vi.spyOn(healthApi, 'fetchLivenessHealth').mockResolvedValue({
      success: true,
      message: 'Backend process is alive',
      data: {
        status: 'ok',
        service: 'metooo-backend',
        uptimeSeconds: 10,
        timestamp: '2026-01-01T00:00:00.000Z',
      },
      meta: {
        requestId: 'req-live',
        timestamp: '2026-01-01T00:00:00.000Z',
      },
    });

    vi.spyOn(healthApi, 'fetchReadinessHealth').mockResolvedValue({
      backendReachable: true,
      databaseReady: true,
      latencyMs: 4,
      statusMessage: 'Backend is ready to serve requests',
      requestId: 'req-ready',
    });

    render(<App />);

    expect(screen.getByText('Metooo')).toBeInTheDocument();
    expect(screen.getByText('Welcome aboard Pune Metro')).toBeInTheDocument();
  });

  it('displays reachable backend and ready MongoDB status, and supports refresh', async () => {
    const livenessSpy = vi.spyOn(healthApi, 'fetchLivenessHealth').mockResolvedValue({
      success: true,
      message: 'Backend process is alive',
      data: {
        status: 'ok',
        service: 'metooo-backend',
        uptimeSeconds: 25,
        timestamp: '2026-01-01T00:00:00.000Z',
      },
      meta: {
        requestId: 'req-live-1',
        timestamp: '2026-01-01T00:00:00.000Z',
      },
    });

    const readinessSpy = vi.spyOn(healthApi, 'fetchReadinessHealth').mockResolvedValue({
      backendReachable: true,
      databaseReady: true,
      latencyMs: 5,
      statusMessage: 'Backend is ready to serve requests',
      requestId: 'req-ready-1',
    });

    const user = userEvent.setup();
    renderHomePage();

    await waitFor(() => {
      expect(screen.getByText('Reachable')).toBeInTheDocument();
      expect(screen.getByText('Ready')).toBeInTheDocument();
    });

    expect(screen.getByText('Ping 5 ms')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /refresh/i }));

    await waitFor(() => {
      expect(livenessSpy).toHaveBeenCalledTimes(2);
      expect(readinessSpy).toHaveBeenCalledTimes(2);
    });
  });

  it('displays error banner when backend is unreachable', async () => {
    vi.spyOn(healthApi, 'fetchLivenessHealth').mockRejectedValue(
      new Error('Unable to reach Metooo backend service'),
    );
    vi.spyOn(healthApi, 'fetchReadinessHealth').mockRejectedValue(
      new Error('Unable to reach Metooo backend service'),
    );

    renderHomePage();

    await waitFor(() => {
      expect(screen.getByText('Unreachable')).toBeInTheDocument();
      expect(screen.getByText('Offline')).toBeInTheDocument();
    });

    expect(screen.getByText('Unable to reach Metooo backend service')).toBeInTheDocument();
  });
});
