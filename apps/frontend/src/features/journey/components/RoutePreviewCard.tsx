import { ArrowRight, GitFork, TrainFront } from 'lucide-react';
import { Badge } from '../../../components/ui/Badge';
import { Card } from '../../../components/ui/Card';
import type { RoutePreviewResult } from '../../../types/journey';

export interface RoutePreviewCardProps {
  preview: RoutePreviewResult;
  onConfirm: () => void;
  isSubmitting: boolean;
}

export function RoutePreviewCard({ preview, onConfirm, isSubmitting }: RoutePreviewCardProps) {
  return (
    <Card className="border-violet-800/50 bg-slate-900/95">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-slate-400">Route Preview • v{preview.routeVersion}</p>
          <h3 className="mt-0.5 text-sm font-semibold text-white">
            {preview.fromStation.name} → {preview.toStation.name}
          </h3>
        </div>
        <Badge variant={preview.isDirect ? 'success' : 'warning'}>
          {preview.isDirect
            ? `${preview.legs[0]?.lineName ?? 'Metro'} · One line · No interchange`
            : `${preview.transferCount === 1 ? 'One' : preview.transferCount} interchange${preview.transferCount > 1 ? 's' : ''} at ${preview.interchangeStations.map((s) => s.name).join(', ')}`}
        </Badge>
      </div>

      {preview.interchangeStations.length > 0 && (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          <GitFork className="h-4 w-4 shrink-0 text-amber-400" />
          <span>
            Interchange at{' '}
            <strong>{preview.interchangeStations.map((s) => s.name).join(', ')}</strong>
          </span>
        </div>
      )}

      <div className="mt-3 space-y-2">
        {preview.legs.map((leg) => (
          <div
            key={leg.legIndex}
            className="rounded-xl border border-slate-800 bg-slate-950/70 px-3 py-2.5"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-semibold text-slate-100">
                <TrainFront className="h-3.5 w-3.5 text-violet-400" />
                Leg {leg.legIndex + 1}: {leg.lineName}
              </span>
              <span className="text-slate-400">{leg.stopCount} stops</span>
            </div>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-slate-300">
              <span>{leg.fromStationName}</span>
              <ArrowRight className="h-3 w-3 text-slate-500" />
              <span>{leg.toStationName}</span>
            </p>
            <p className="mt-0.5 text-[11px] text-slate-400">{leg.direction}</p>
          </div>
        ))}
      </div>

      <button
        type="button"
        onClick={onConfirm}
        disabled={isSubmitting}
        className="mt-4 w-full rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {isSubmitting ? 'Starting Journey...' : 'Confirm Journey'}
      </button>
    </Card>
  );
}
