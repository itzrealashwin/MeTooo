import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from '../components/layout/AppShell';
import { HomePage } from '../features/home/HomePage';
import { JourneyPage } from '../features/journey/JourneyPage';
import { EntryReadyPage } from '../features/passenger-entry/EntryReadyPage';
import { WelcomePage } from '../features/passenger-entry/WelcomePage';

export const router = createBrowserRouter([
  {
    path: '/',
    element: (
      <AppShell>
        <WelcomePage />
      </AppShell>
    ),
  },
  {
    path: '/entry/next',
    element: (
      <AppShell>
        <EntryReadyPage />
      </AppShell>
    ),
  },
  {
    path: '/system-status',
    element: (
      <AppShell>
        <HomePage />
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
