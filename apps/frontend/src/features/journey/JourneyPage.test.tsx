import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as journeyApi from '../../lib/api/journey';
import * as journeySocket from '../../lib/realtime/journeySocket';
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
      expect(
        screen.getByText('One interchange at District Court (Civil Court)'),
      ).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Confirm Journey' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Confirm Journey' }));

    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(1);
      expect(screen.getAllByText('Waiting to match your train...').length).toBeGreaterThan(0);
    });
  });

  it('restores transfer state (PCMC -> District Court -> Maan), confirms boarding, and handles real-time socket updates', async () => {
    let capturedOnJourneyUpdated: ((j: JourneyRecord) => void) | undefined;
    let capturedOnMembershipChanged:
      | ((p: journeySocket.RoomMembershipChangedPayload) => void)
      | undefined;

    vi.spyOn(journeySocket, 'subscribeToJourneyEvents').mockImplementation((opts) => {
      capturedOnJourneyUpdated = opts.onJourneyUpdated;
      capturedOnMembershipChanged = opts.onRoomMembershipChanged;
      return () => {};
    });

    const pinkLeg: JourneyRecord['legs'][number] = {
      legIndex: 1,
      lineId: 'PINK',
      lineName: 'Pink Line',
      direction: 'Towards Maan',
      fromStationId: 'DISTRICT_COURT',
      fromStationName: 'District Court (Civil Court)',
      toStationId: 'MAAN',
      toStationName: 'Maan',
      stopCount: 22,
      stationIds: ['DISTRICT_COURT', 'MAAN'],
      status: 'TRANSFER_PENDING',
    };

    const transferJourney: JourneyRecord = {
      journeyId: 'jrn_transfer_pink',
      passengerId: 'psg_1',
      status: 'IN_TRANSFER',
      routeVersion: '2026.12.0',
      fromStationId: 'PCMC',
      fromStationName: 'PCMC',
      toStationId: 'MAAN',
      toStationName: 'Maan',
      isDirect: false,
      transferCount: 1,
      totalStops: 32,
      currentLegIndex: 1,
      legs: [{ ...MOCK_PREVIEW.legs[0]!, status: 'COMPLETED' }, pinkLeg],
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
        legs: [transferJourney.legs[0]!, { ...pinkLeg, status: 'WAITING_FOR_NEXT_TRAIN' }],
      },
      replayed: false,
    });

    const user = userEvent.setup();
    renderJourneyPage();

    await waitFor(() => {
      expect(screen.getByText('Previous train group chat paused')).toBeInTheDocument();
      expect(
        screen.getByText(
          "You're at District Court (Civil Court). Board the Pink Line to continue.",
        ),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Paused chat input')).toBeDisabled();
    });

    await user.click(screen.getByRole('button', { name: "I've boarded the Pink Line" }));

    await waitFor(() => {
      expect(confirmSpy).toHaveBeenCalledTimes(1);
      expect(screen.getAllByText('Waiting to match your train...').length).toBeGreaterThan(0);
    });

    // Simulate real-time Socket.IO train match update without manual refresh
    act(() => {
      capturedOnMembershipChanged?.({
        action: 'JOINED',
        roomId: 'train:PINK:PK-404',
        journeyId: 'jrn_transfer_pink',
        legIndex: 1,
        reason: 'Matched to Pink Line train PK-404',
      });
      capturedOnJourneyUpdated?.({
        ...transferJourney,
        status: 'ACTIVE',
        activeRoomId: 'train:PINK:PK-404',
        outsideMetroExempt: false,
        legs: [
          transferJourney.legs[0]!,
          {
            ...pinkLeg,
            status: 'ACTIVE',
            assignedTrainId: 'PK-404',
            roomId: 'train:PINK:PK-404',
          },
        ],
      });
    });

    await waitFor(() => {
      expect(screen.getAllByText('Pink Line GC — Active').length).toBeGreaterThan(0);
      expect(screen.getByText(/Matched to Pink Line train PK-404/)).toBeInTheDocument();
    });
  });

  it('supports station search, prevents same-station selection, renders direct preview, and preserves idempotency key on retry', async () => {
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

    const directPreview: RoutePreviewResult = {
      routeVersion: '2026.12.0',
      fromStation: MOCK_STATIONS[2]!,
      toStation: MOCK_STATIONS[1]!,
      isDirect: true,
      transferCount: 0,
      totalStops: 10,
      interchangeStations: [],
      legs: [
        {
          legIndex: 0,
          lineId: 'AQUA',
          lineName: 'Aqua Line',
          direction: 'Towards Ramwadi',
          fromStationId: 'VANAZ',
          fromStationName: 'Vanaz',
          toStationId: 'DISTRICT_COURT',
          toStationName: 'District Court (Civil Court)',
          stopCount: 10,
          stationIds: ['VANAZ', 'DISTRICT_COURT'],
        },
      ],
    };

    vi.spyOn(journeyApi, 'fetchRoutePreview').mockResolvedValue(directPreview);

    const createdDirectJourney: JourneyRecord = {
      journeyId: 'jrn_direct_1',
      passengerId: 'psg_1',
      status: 'ACTIVE',
      routeVersion: '2026.12.0',
      fromStationId: 'VANAZ',
      fromStationName: 'Vanaz',
      toStationId: 'DISTRICT_COURT',
      toStationName: 'District Court (Civil Court)',
      isDirect: true,
      transferCount: 0,
      totalStops: 10,
      currentLegIndex: 0,
      legs: [{ ...directPreview.legs[0]!, status: 'WAITING_TO_BOARD' }],
      activeRoomId: null,
      transferExpiresAt: null,
      outsideMetroExempt: false,
      createdAt: '2026-12-03T00:00:00.000Z',
      updatedAt: '2026-12-03T00:00:00.000Z',
    };

    const createSpy = vi
      .spyOn(journeyApi, 'createJourney')
      .mockRejectedValueOnce(new Error('Network error'))
      .mockResolvedValueOnce({ journey: createdDirectJourney, replayed: false });

    const user = userEvent.setup();
    renderJourneyPage();

    await waitFor(() => {
      expect(screen.getByText('Where are you travelling?')).toBeInTheDocument();
    });

    // Empty search state
    const searchFrom = screen.getByLabelText('Search From');
    await user.type(searchFrom, 'NonExistentStation');
    expect(screen.getByText('No matching operational stations found.')).toBeInTheDocument();
    await user.clear(searchFrom);

    // Select Vanaz in From -> Vanaz is disabled in To
    await user.selectOptions(screen.getByLabelText('From'), 'VANAZ');
    const toSelect = screen.getByLabelText('To') as HTMLSelectElement;
    const vanazOptionInTo = Array.from(toSelect.options).find((o) => o.value === 'VANAZ');
    expect(vanazOptionInTo?.disabled).toBe(true);

    // Select District Court in To -> Direct preview badge renders
    await user.selectOptions(toSelect, 'DISTRICT_COURT');
    await waitFor(() => {
      expect(screen.getByText('Aqua Line · One line · No interchange')).toBeInTheDocument();
    });

    // First Confirm Journey fails, second attempt reuses exact same idempotencyKey
    await user.click(screen.getByRole('button', { name: 'Confirm Journey' }));
    await waitFor(() => {
      expect(screen.getByText('Failed to create journey')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Confirm Journey' }));
    await waitFor(() => {
      expect(createSpy).toHaveBeenCalledTimes(2);
    });

    const firstKey = createSpy.mock.calls[0]?.[0].idempotencyKey;
    const secondKey = createSpy.mock.calls[1]?.[0].idempotencyKey;
    expect(firstKey).toBeTruthy();
    expect(secondKey).toBe(firstKey);
  });
});
