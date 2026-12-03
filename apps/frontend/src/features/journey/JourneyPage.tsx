import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowUpDown, RefreshCw, Route } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { ApiClientError } from '../../lib/api/client';
import {
  cancelJourney,
  completeJourney,
  confirmTransfer,
  createJourney,
  devSimulateInterchange,
  devSimulateTrainMatch,
  fetchCurrentJourney,
  fetchOpenStations,
  fetchRoutePreview,
} from '../../lib/api/journey';
import {
  subscribeToJourneyEvents,
  type RoomMembershipChangedPayload,
} from '../../lib/realtime/journeySocket';
import { getPassengerSession } from '../../lib/session/passengerSession';
import { ActiveJourneyView } from './components/ActiveJourneyView';
import { RoutePreviewCard } from './components/RoutePreviewCard';
import { StationSelector } from './components/StationSelector';

function createIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `idem_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
}

export function JourneyPage() {
  const queryClient = useQueryClient();
  const [fromStationId, setFromStationId] = useState('');
  const [toStationId, setToStationId] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);
  const [lastMembershipEvent, setLastMembershipEvent] =
    useState<RoomMembershipChangedPayload | null>(null);

  useEffect(() => {
    const { passengerId } = getPassengerSession();
    return subscribeToJourneyEvents({
      passengerId,
      onJourneyUpdated: (updatedJourney) => {
        if (updatedJourney.status === 'COMPLETED' || updatedJourney.status === 'CANCELLED') {
          queryClient.setQueryData(['journey', 'current'], null);
        } else {
          queryClient.setQueryData(['journey', 'current'], updatedJourney);
        }
      },
      onRoomMembershipChanged: (payload) => {
        setLastMembershipEvent(payload);
      },
    });
  }, [queryClient]);

  // Preserve idempotency keys across retries for the same intent
  const createIdempotencyKeyRef = useRef<string>(createIdempotencyKey());
  const transferIdempotencyKeyRef = useRef<string>(createIdempotencyKey());

  const currentJourneyQuery = useQuery({
    queryKey: ['journey', 'current'],
    queryFn: fetchCurrentJourney,
  });

  const stationsQuery = useQuery({
    queryKey: ['metro', 'stations'],
    queryFn: () => fetchOpenStations(),
  });

  const canPreview = Boolean(fromStationId && toStationId && fromStationId !== toStationId);

  const previewQuery = useQuery({
    queryKey: ['metro', 'preview', fromStationId, toStationId],
    queryFn: () => fetchRoutePreview(fromStationId, toStationId),
    enabled: canPreview,
  });

  const createMutation = useMutation({
    mutationFn: () =>
      createJourney({
        fromStationId,
        toStationId,
        idempotencyKey: createIdempotencyKeyRef.current,
      }),
    onSuccess: ({ journey }) => {
      setActionError(null);
      createIdempotencyKeyRef.current = createIdempotencyKey();
      queryClient.setQueryData(['journey', 'current'], journey);
    },
    onError: (err) => {
      setActionError(err instanceof ApiClientError ? err.message : 'Failed to create journey');
    },
  });

  const confirmTransferMutation = useMutation({
    mutationFn: (journeyId: string) =>
      confirmTransfer({
        journeyId,
        idempotencyKey: transferIdempotencyKeyRef.current,
      }),
    onSuccess: ({ journey }) => {
      setActionError(null);
      transferIdempotencyKeyRef.current = createIdempotencyKey();
      queryClient.setQueryData(['journey', 'current'], journey);
    },
    onError: (err) => {
      setActionError(err instanceof ApiClientError ? err.message : 'Failed to confirm transfer');
    },
  });

  const cancelMutation = useMutation({
    mutationFn: (journeyId: string) => cancelJourney(journeyId),
    onSuccess: () => {
      setActionError(null);
      queryClient.setQueryData(['journey', 'current'], null);
    },
    onError: (err) => {
      setActionError(err instanceof ApiClientError ? err.message : 'Failed to cancel journey');
    },
  });

  const completeMutation = useMutation({
    mutationFn: (journeyId: string) => completeJourney(journeyId),
    onSuccess: () => {
      setActionError(null);
      queryClient.setQueryData(['journey', 'current'], null);
    },
    onError: (err) => {
      setActionError(err instanceof ApiClientError ? err.message : 'Failed to complete journey');
    },
  });

  const simMatchMutation = useMutation({
    mutationFn: (journeyId: string) => devSimulateTrainMatch(journeyId),
    onSuccess: (journey) => {
      setActionError(null);
      queryClient.setQueryData(['journey', 'current'], journey);
    },
    onError: (err) => {
      setActionError(err instanceof ApiClientError ? err.message : 'Simulation failed');
    },
  });

  const simInterchangeMutation = useMutation({
    mutationFn: (journeyId: string) => devSimulateInterchange(journeyId),
    onSuccess: (journey) => {
      setActionError(null);
      queryClient.setQueryData(['journey', 'current'], journey);
    },
    onError: (err) => {
      setActionError(err instanceof ApiClientError ? err.message : 'Simulation failed');
    },
  });

  const handleSelectFrom = (stationId: string) => {
    setFromStationId(stationId);
    setActionError(null);
    createIdempotencyKeyRef.current = createIdempotencyKey();
  };

  const handleSelectTo = (stationId: string) => {
    setToStationId(stationId);
    setActionError(null);
    createIdempotencyKeyRef.current = createIdempotencyKey();
  };

  const handleSwapStations = () => {
    setFromStationId(toStationId);
    setToStationId(fromStationId);
    setActionError(null);
    createIdempotencyKeyRef.current = createIdempotencyKey();
  };

  const isMutating =
    createMutation.isPending ||
    confirmTransferMutation.isPending ||
    cancelMutation.isPending ||
    completeMutation.isPending ||
    simMatchMutation.isPending ||
    simInterchangeMutation.isPending;

  if (currentJourneyQuery.isLoading) {
    return (
      <Card>
        <p className="text-sm text-slate-300">Restoring your metro journey...</p>
      </Card>
    );
  }

  if (currentJourneyQuery.isError) {
    return (
      <Card className="border-rose-900/60">
        <div className="flex items-start gap-2 text-rose-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="space-y-2">
            <p className="text-sm font-medium">Unable to load current journey</p>
            <p className="text-xs text-rose-200/80">{currentJourneyQuery.error.message}</p>
            <button
              type="button"
              onClick={() => void currentJourneyQuery.refetch()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-700/60 bg-rose-950/60 px-3 py-1.5 text-xs font-medium text-rose-100"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        </div>
      </Card>
    );
  }

  const activeJourney = currentJourneyQuery.data;

  if (activeJourney) {
    return (
      <div className="space-y-4">
        {actionError && (
          <div className="rounded-xl border border-rose-800/60 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
            {actionError}
          </div>
        )}
        <ActiveJourneyView
          journey={activeJourney}
          lastMembershipEvent={lastMembershipEvent}
          isBusy={isMutating}
          onConfirmTransfer={() => confirmTransferMutation.mutate(activeJourney.journeyId)}
          onCancel={() => cancelMutation.mutate(activeJourney.journeyId)}
          onReselect={() => cancelMutation.mutate(activeJourney.journeyId)}
          onComplete={() => completeMutation.mutate(activeJourney.journeyId)}
          onDevSimulateTrainMatch={() => simMatchMutation.mutate(activeJourney.journeyId)}
          onDevSimulateInterchange={() => simInterchangeMutation.mutate(activeJourney.journeyId)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <Card>
        <div className="mb-4 flex items-center gap-2">
          <Route className="h-4 w-4 text-violet-400" />
          <h1 className="text-base font-semibold text-white">Where are you travelling?</h1>
        </div>

        {stationsQuery.isLoading ? (
          <p className="text-sm text-slate-400">Loading operational Pune Metro stations...</p>
        ) : stationsQuery.isError ? (
          <div className="space-y-2 text-xs text-rose-300">
            <p>{stationsQuery.error.message}</p>
            <button
              type="button"
              onClick={() => void stationsQuery.refetch()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs text-slate-200"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <StationSelector
              id="from-station"
              label="From"
              stations={stationsQuery.data?.stations ?? []}
              selectedStationId={fromStationId}
              disabledStationId={toStationId}
              onSelect={handleSelectFrom}
            />

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSwapStations}
                disabled={!fromStationId && !toStationId}
                aria-label="Swap stations"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-40"
              >
                <ArrowUpDown className="h-3.5 w-3.5" />
                Swap
              </button>
            </div>

            <StationSelector
              id="to-station"
              label="To"
              stations={stationsQuery.data?.stations ?? []}
              selectedStationId={toStationId}
              disabledStationId={fromStationId}
              onSelect={handleSelectTo}
            />
          </div>
        )}
      </Card>

      {actionError && (
        <div className="rounded-xl border border-rose-800/60 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
          {actionError}
        </div>
      )}

      {canPreview && previewQuery.isLoading && (
        <Card>
          <p className="text-sm text-slate-400">Calculating optimal metro route...</p>
        </Card>
      )}

      {canPreview && previewQuery.isError && (
        <Card className="border-rose-900/60">
          <p className="text-xs text-rose-300">{previewQuery.error.message}</p>
        </Card>
      )}

      {canPreview && previewQuery.data && (
        <RoutePreviewCard
          preview={previewQuery.data}
          onConfirm={() => createMutation.mutate()}
          isSubmitting={createMutation.isPending}
        />
      )}
    </div>
  );
}
