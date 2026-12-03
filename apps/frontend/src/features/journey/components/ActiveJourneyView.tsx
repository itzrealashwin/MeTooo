import {
  CheckCircle2,
  Clock,
  MessageSquareOff,
  Radio,
  RotateCcw,
  TrainFront,
  XCircle,
} from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Card } from '../../../components/ui/Card';
import type { JourneyLeg, JourneyRecord } from '../../../types/journey';

export interface ActiveJourneyViewProps {
  journey: JourneyRecord;
  isBusy: boolean;
  onConfirmTransfer: () => void;
  onCancel: () => void;
  onReselect: () => void;
  onComplete: () => void;
  onDevSimulateTrainMatch: () => void;
  onDevSimulateInterchange: () => void;
}

function formatLegStatusLabel(leg: JourneyLeg, journey: JourneyRecord): string {
  switch (leg.status) {
    case 'WAITING_TO_BOARD':
    case 'WAITING_FOR_NEXT_TRAIN':
      return 'Waiting to match train...';
    case 'ACTIVE':
      return `Active — ${leg.lineName} GC`;
    case 'TRANSFER_PENDING':
      return `Transfer pending at ${leg.fromStationName}`;
    case 'COMPLETED':
      return 'Completed';
    case 'PLANNED':
      return `Planned (${journey.isDirect ? 'Direct' : 'Next leg'})`;
  }
}

function getLegBadgeVariant(
  status: JourneyLeg['status'],
): 'neutral' | 'success' | 'warning' | 'danger' {
  switch (status) {
    case 'ACTIVE':
    case 'COMPLETED':
      return 'success';
    case 'TRANSFER_PENDING':
      return 'warning';
    case 'WAITING_TO_BOARD':
    case 'WAITING_FOR_NEXT_TRAIN':
    case 'PLANNED':
      return 'neutral';
  }
}

export function ActiveJourneyView({
  journey,
  isBusy,
  onConfirmTransfer,
  onCancel,
  onReselect,
  onComplete,
  onDevSimulateTrainMatch,
  onDevSimulateInterchange,
}: ActiveJourneyViewProps) {
  const currentLeg = journey.legs[journey.currentLegIndex];
  const isTransferPending =
    journey.status === 'IN_TRANSFER' && currentLeg?.status === 'TRANSFER_PENDING';
  const isAwaitingMatch =
    currentLeg?.status === 'WAITING_TO_BOARD' || currentLeg?.status === 'WAITING_FOR_NEXT_TRAIN';
  const isActiveLeg = journey.status === 'ACTIVE' && currentLeg?.status === 'ACTIVE';
  const hasNextLeg = journey.currentLegIndex < journey.legs.length - 1;
  const isFinalLegActive = isActiveLeg && !hasNextLeg;

  return (
    <div className="space-y-4">
      <Card className="border-sky-800/40 bg-gradient-to-br from-slate-900 via-slate-900 to-sky-950/30">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-400">
              Active Journey • v{journey.routeVersion}
            </p>
            <h2 className="mt-0.5 text-base font-semibold text-white">
              {journey.fromStationName} → {journey.toStationName}
            </h2>
          </div>
          <Badge variant={journey.status === 'IN_TRANSFER' ? 'warning' : 'success'}>
            {journey.status === 'IN_TRANSFER' ? 'In Transfer' : journey.status}
          </Badge>
        </div>

        {journey.activeRoomId && (
          <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
            <Radio className="h-4 w-4 shrink-0 text-emerald-400" />
            <span>
              Connected to train room <code className="font-mono">{journey.activeRoomId}</code>
            </span>
          </div>
        )}

        {isTransferPending && currentLeg && (
          <div className="mt-3 space-y-3 rounded-xl border border-amber-500/40 bg-amber-950/30 p-3">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
              <MessageSquareOff className="h-4 w-4 shrink-0" />
              <span>Previous train group chat paused</span>
            </div>
            <p className="text-sm font-medium text-white">
              You&apos;re at {currentLeg.fromStationName}. Board the {currentLeg.lineName} to
              continue.
            </p>
            <button
              type="button"
              onClick={onConfirmTransfer}
              disabled={isBusy}
              className="w-full rounded-xl bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
            >
              {isBusy ? 'Confirming...' : `I've boarded the ${currentLeg.lineName}`}
            </button>
          </div>
        )}
      </Card>

      <Card>
        <h3 className="mb-3 text-xs font-semibold tracking-wide text-slate-400 uppercase">
          Journey Legs
        </h3>
        <div className="space-y-2.5">
          {journey.legs.map((leg) => {
            const isCurrent = leg.legIndex === journey.currentLegIndex;
            return (
              <div
                key={leg.legIndex}
                className={`rounded-xl border px-3 py-2.5 ${
                  isCurrent
                    ? 'border-violet-500/50 bg-slate-950/90'
                    : 'border-slate-800 bg-slate-950/50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-100">
                    <TrainFront className="h-3.5 w-3.5 text-violet-400" />
                    Leg {leg.legIndex + 1}: {leg.lineName}
                  </span>
                  <Badge variant={getLegBadgeVariant(leg.status)}>
                    {formatLegStatusLabel(leg, journey)}
                  </Badge>
                </div>
                <p className="mt-1 text-xs text-slate-300">
                  {leg.fromStationName} → {leg.toStationName} ({leg.direction})
                </p>
                {leg.assignedTrainId && (
                  <p className="mt-1 text-[11px] text-slate-400">
                    Train: <code className="text-slate-300">{leg.assignedTrainId}</code> • Room:{' '}
                    <code className="text-slate-300">{leg.roomId}</code>
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {isFinalLegActive && (
            <button
              type="button"
              onClick={onComplete}
              disabled={isBusy}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
            >
              <CheckCircle2 className="h-3.5 w-3.5" />
              Complete Journey
            </button>
          )}
          <button
            type="button"
            onClick={onReselect}
            disabled={isBusy}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium text-slate-200 transition hover:bg-slate-700 disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reselect
          </button>
          <button
            type="button"
            onClick={onCancel}
            disabled={isBusy}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-rose-800/60 bg-rose-950/40 px-3 py-2 text-xs font-medium text-rose-200 transition hover:bg-rose-900/50 disabled:opacity-50"
          >
            <XCircle className="h-3.5 w-3.5" />
            Cancel
          </button>
        </div>
      </Card>

      <Card className="border-dashed border-slate-800 bg-slate-950/50">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-400">
          <Clock className="h-3.5 w-3.5" />
          <span>Dev / Module 3 Train Match Simulator</span>
        </div>
        <div className="mt-2.5 flex flex-wrap gap-2">
          {isAwaitingMatch && (
            <button
              type="button"
              onClick={onDevSimulateTrainMatch}
              disabled={isBusy}
              className="rounded-lg border border-sky-700/50 bg-sky-950/40 px-2.5 py-1.5 text-xs font-medium text-sky-200 hover:bg-sky-900/40 disabled:opacity-50"
            >
              Simulate Train Match
            </button>
          )}
          {isActiveLeg && hasNextLeg && (
            <button
              type="button"
              onClick={onDevSimulateInterchange}
              disabled={isBusy}
              className="rounded-lg border border-amber-700/50 bg-amber-950/40 px-2.5 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-900/40 disabled:opacity-50"
            >
              Simulate Interchange Arrival
            </button>
          )}
        </div>
      </Card>
    </div>
  );
}
