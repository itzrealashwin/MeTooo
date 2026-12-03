import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as journeyApi from '../../lib/api/journey';
import type { JourneyRecord, MetroStation, RoutePreviewResult } from '../../types/journey';
import { JourneyPage } from './JourneyPage';

const MOCK_STATIONS: MetroStation[] = [
  {
    stationId: 'PCMC',
    name: 'PCMC',
    lines: ['PURPLE'],
    sequenceByLine: { PURPLE: 1 },
    coordinates: { lat: 18.6298, lng: 73.8007 },
    geofenceRadiusMeters: 150,
    operationalStatus: 'OPEN',
  },
  {
    stationId: 'DISTRICT_COURT',
    name: 'District Court (Civil Court)',
    lines: ['PURPLE', 'AQUA'],
    sequenceByLine: { PURPLE: 11, AQUA: 9 },
    coordinates: { lat: 18.5246, lng: 73.8548 },
    geofenceRadiusMeters: 200,
    operationalStatus: 'OPEN',
  },
  {
    stationId: 'VANAZ',
    name: 'Vanaz',
    lines: ['AQUA'],
    sequenceByLine: { AQUA: 1 },
    coordinates: { lat: 18.5096, lng: 73.8065 },
    geofenceRadiusMeters: 150,
    operationalStatus: 'OPEN',
  },
];

const MOCK_PREVIEW: RoutePreviewResult = {
  routeVersion: '2026.12.0',
  fromStation: MOCK_STATIONS[0]!,
  toStation: MOCK_STATIONS[2]!,
  isDirect: false,
  transferCount: 1,
  totalStops: 18,
  interchangeStations: [{ stationId: 'DISTRICT_COURT', name: 'District Court (Civil Court)' }],
  legs: [
    {
      legIndex: 0,
      lineId: 'PURPLE',
      lineName: 'Purple Line',
      direction: 'Towards Swargate',
      fromStationId: 'PCMC',
      fromStationName: 'PCMC',
      toStationId: 'DISTRICT_COURT',
      toStationName: 'District Court (Civil Court)',
      interchangeStationId: 'DISTRICT_COURT',
      interchangeStationName: 'District Court (Civil Court)',
      stopCount: 10,
      stationIds: ['PCMC', 'DISTRICT_COURT'],
    },
    {
      legIndex: 1,
      lineId: 'AQUA',
      lineName: 'Aqua Line',
      direction: 'Towards Vanaz',
      fromStationId: 'DISTRICT_COURT',
      fromStationName: 'District Court (Civil Court)',
      toStationId: 'VANAZ',
      toStationName: 'Vanaz',
      stopCount: 8,
      stationIds: ['DISTRICT_COURT', 'VANAZ'],
    },
  ],
};

function renderJourneyPage() {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <JourneyPage />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('JourneyPage', () => {
  it('allows selecting stations, previewing an interchange route, and confirming journey', async () => {
    vi.spyOn(journeyApi, 'fetchCurrentJourney').mockResolvedValue(null);
    vi.spyOn(journeyApi, 'fetchOpenStations').mockResolvedValue({
      routeVersion: '2026.12.0',
      lines: {
        PURPLE: { lineId: 'PURPLE', name: 'Purple Line', colorHex: '#8b5cf6' },
        AQUA: { lineId: 'AQUA', name: 'Aqua Line', colorHex: '#0ea5e9' },
        PINK: { lineId: 'PINK', name: 'Pink Line', colorHex: '#ec4899' },
      },
      stations: MOCK_STATIONS,
    });
    vi.spyOn(journeyApi, 'fetchRoutePreview').mockResolvedValue(MOCK_PREVIEW);

    const createdJourney: JourneyRecord = {
      journeyId: 'jrn_1',
      passengerId: 'psg_1',
      status: 'ACTIVE',
      routeVersion: '2026.12.0',
      fromStationId: 'PCMC',
      fromStationName: 'PCMC',
      toStationId: 'VANAZ',
      toStationName: 'Vanaz',
      isDirect: false,
      transferCount: 1,
      totalStops: 18,
      currentLegIndex: 0,
      legs: [
        { ...MOCK_PREVIEW.legs[0]!, status: 'WAITING_TO_BOARD' },
        { ...MOCK_PREVIEW.legs[1]!, status: 'PLANNED' },
      ],
      activeRoomId: null,
      transferExpiresAt: null,
      outsideMetroExempt: false,
      createdAt: '2026-12-03T00:00:00.000Z',
      updatedAt: '2026-12-03T00:00:00.000Z',
    };

    const createSpy = vi.spyOn(journeyApi, 'createJourney').mockResolvedValue({
      journey: createdJourney,
      replayed: false,
    });

    const user = userEvent.setup();
    renderJourneyPage();

    await waitFor(() => {
      expect(screen.getByLabelText('From')).toBeInTheDocument();
    });

    await user.selectOptions(screen.getByLabelText('From'), 'PCMC');
    await user.selectOptions(screen.getByLabelText('To'), 'VANAZ');

    await waitFor(() => {
      expect(screen.getByText('1 Interchange')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Confirm Journey' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Confirm Journey' }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Waiting to match train...')).toBeInTheDocument();
    });
  });

  it('restores transfer state and confirms boarding next line', async () => {
    const transferJourney: JourneyRecord = {
      journeyId: 'jrn_transfer',
      passengerId: 'psg_1',
      status: 'IN_TRANSFER',
      routeVersion: '2026.12.0',
      fromStationId: 'PCMC',
      fromStationName: 'PCMC',
      toStationId: 'VANAZ',
      toStationName: 'Vanaz',
      isDirect: false,
      transferCount: 1,
      totalStops: 18,
      currentLegIndex: 1,
      legs: [
        { ...MOCK_PREVIEW.legs[0]!, status: 'COMPLETED' },
        { ...MOCK_PREVIEW.legs[1]!, status: 'TRANSFER_PENDING' },
      ],
      activeRoomId: null,
      transferExpiresAt: '2026-12-03T01:00:00.000Z',
      outsideMetroExempt: true,
      createdAt: '2026-12-03T00:00:00.000Z',
      updatedAt: '2026-12-03T00:00:00.000Z',
    };

    vi.spyOn(journeyApi, 'fetchCurrentJourney').mockResolvedValue(transferJourney);
    vi.spyOn(journeyApi, 'fetchOpenStations').mockResolvedValue({
      routeVersion: '2026.12.0',
      lines: {
        PURPLE: { lineId: 'PURPLE', name: 'Purple Line', colorHex: '#8b5cf6' },
        AQUA: { lineId: 'AQUA', name: 'Aqua Line', colorHex: '#0ea5e9' },
        PINK: { lineId: 'PINK', name: 'Pink Line', colorHex: '#ec4899' },
      },
      stations: MOCK_STATIONS,
    });

    const confirmSpy = vi.spyOn(journeyApi, 'confirmTransfer').mockResolvedValue({
      journey: {
        ...transferJourney,
        legs: [
          transferJourney.legs[0]!,
          { ...transferJourney.legs[1]!, status: 'WAITING_FOR_NEXT_TRAIN' },
        ],
      },
      replayed: false,
    });

    const user = userEvent.setup();
    renderJourneyPage();

    await waitFor(() => {
      expect(screen.getByText('Previous train group chat paused')).toBeInTheDocument();
      expect(
        screen.getByText(
          "You're at District Court (Civil Court). Board the Aqua Line to continue.",
        ),
      ).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: "I've boarded the Aqua Line" }));

    await waitFor(() => {
      expect(confirmSpy).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Waiting to match train...')).toBeInTheDocument();
    });
  });
});
