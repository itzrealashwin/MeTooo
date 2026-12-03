import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { HomePage } from '../features/home/HomePage';
import { JourneyPage } from '../features/journey/JourneyPage';
import { EntryReadyPage } from '../features/passenger-entry/EntryReadyPage';
import { WelcomePage } from '../features/passenger-entry/WelcomePage';
import { LocationReconnectPage } from '../features/sessions/LocationReconnectPage';
import { RideAccessReadyPage } from '../features/sessions/RideAccessReadyPage';
import { SessionLifecycleGate } from '../features/sessions/SessionLifecycleGate';
import { SessionStatusPage } from '../features/sessions/SessionStatusPage';

export const router = createBrowserRouter([
  {
    path: '/',
    element: (
      <AppShell>
        <SessionLifecycleGate>
          <WelcomePage />
        </SessionLifecycleGate>
      </AppShell>
    ),
  },
  {
    path: '/entry/next',
    element: (
      <AppShell>
        <SessionLifecycleGate>
          <EntryReadyPage />
        </SessionLifecycleGate>
      </AppShell>
    ),
  },
  {
    path: '/verification/reconnect',
    element: (
      <AppShell>
        <SessionLifecycleGate>
          <LocationReconnectPage />
        </SessionLifecycleGate>
      </AppShell>
    ),
  },
  {
    path: '/ride',
    element: (
      <AppShell>
        <SessionLifecycleGate>
          <RideAccessReadyPage />
        </SessionLifecycleGate>
      </AppShell>
    ),
  },
  {
    path: '/session/revoked',
    element: (
      <AppShell>
        <SessionLifecycleGate>
          <SessionStatusPage variant="revoked" />
        </SessionLifecycleGate>
      </AppShell>
    ),
  },
  {
    path: '/session/suspended',
    element: (
      <AppShell>
        <SessionLifecycleGate>
          <SessionStatusPage variant="suspended" />
        </SessionLifecycleGate>
      </AppShell>
    ),
  },
  {
    path: '/session/expired',
    element: (
      <AppShell>
        <SessionLifecycleGate>
          <SessionStatusPage variant="expired" />
        </SessionLifecycleGate>
      </AppShell>
    ),
  },
  {
    path: '/system-status',
    element: (
      <AppShell>
        <SessionLifecycleGate bypassRedirect>
          <HomePage />
        </SessionLifecycleGate>
      </AppShell>
    ),
  },
  {
    path: '/journey',
    element: (
      <AppShell>
        <JourneyPage />
      </AppShell>
    ),
  },
]);
