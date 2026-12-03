import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { ErrorBoundary } from '../components/layout/ErrorBoundary';
import { PassengerEntryProvider } from '../features/passenger-entry/PassengerEntryProvider';
import { SessionProvider } from '../features/sessions/SessionProvider';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

export interface AppProvidersProps {
  children: ReactNode;
}

export function AppProviders({ children }: AppProvidersProps) {
  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <SessionProvider>
          <PassengerEntryProvider>{children}</PassengerEntryProvider>
        </SessionProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
