import { Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { MetroLineId, MetroStation } from '../../../types/journey';

const LINE_BADGE_STYLES: Record<MetroLineId, string> = {
  PURPLE: 'bg-violet-500/20 text-violet-300 border-violet-500/30',
  AQUA: 'bg-sky-500/20 text-sky-300 border-sky-500/30',
  PINK: 'bg-pink-500/20 text-pink-300 border-pink-500/30',
};

const LINE_LABELS: Record<MetroLineId, string> = {
  PURPLE: 'Purple Line',
  AQUA: 'Aqua Line',
  PINK: 'Pink Line',
};

const LINE_ORDER: MetroLineId[] = ['PURPLE', 'AQUA', 'PINK'];

export interface StationSelectorProps {
  id: string;
  label: string;
  stations: MetroStation[];
  selectedStationId: string;
  disabledStationId?: string;
  onSelect: (stationId: string) => void;
}

export function StationSelector({
  id,
  label,
  stations,
  selectedStationId,
  disabledStationId,
  onSelect,
}: StationSelectorProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeLineFilter, setActiveLineFilter] = useState<'ALL' | MetroLineId>('ALL');

  const filteredStations = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return stations.filter((station) => {
      const matchesLine =
        activeLineFilter === 'ALL' || station.lines.includes(activeLineFilter);
      const matchesQuery =
        !query ||
        station.name.toLowerCase().includes(query) ||
        station.stationId.toLowerCase().includes(query);
      return matchesLine && matchesQuery;
    });
  }, [stations, searchTerm, activeLineFilter]);

  const groupedByLine = useMemo(() => {
    const targetLines = activeLineFilter === 'ALL' ? LINE_ORDER : [activeLineFilter];

    return targetLines
      .map((lineId) => {
        const lineStations = filteredStations
          .filter((station) => station.lines.includes(lineId))
          .sort(
            (a, b) =>
              (a.sequenceByLine[lineId] ?? Number.MAX_SAFE_INTEGER) -
              (b.sequenceByLine[lineId] ?? Number.MAX_SAFE_INTEGER),
          );

        return {
          lineId,
          lineLabel: LINE_LABELS[lineId],
          stations: lineStations,
        };
      })
      .filter((group) => group.stations.length > 0);
  }, [filteredStations, activeLineFilter]);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="text-xs font-semibold tracking-wide text-slate-300 uppercase">
          {label}
        </label>
        {selectedStationId && (
          <button
            type="button"
            onClick={() => onSelect('')}
            className="text-xs text-slate-400 hover:text-slate-200"
          >
            Clear
          </button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5" role="group" aria-label={`${label} line filter`}>
        <button
          type="button"
          onClick={() => setActiveLineFilter('ALL')}
          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
            activeLineFilter === 'ALL'
              ? 'border-slate-500 bg-slate-700 text-white'
              : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
          }`}
        >
          All Lines
        </button>
        {LINE_ORDER.map((lineId) => (
          <button
            key={lineId}
            type="button"
            onClick={() => setActiveLineFilter(lineId)}
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition ${
              activeLineFilter === lineId
                ? LINE_BADGE_STYLES[lineId]
                : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
            }`}
          >
            {LINE_LABELS[lineId].replace(' Line', '')}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-slate-500" />
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder={`Search ${label.toLowerCase()} station...`}
          aria-label={`Search ${label}`}
          className="w-full rounded-xl border border-slate-800 bg-slate-950/70 py-2 pr-3 pl-9 text-sm text-slate-100 placeholder:text-slate-500 focus:border-violet-500 focus:outline-none"
        />
      </div>

      <select
        id={id}
        aria-label={label}
        value={selectedStationId}
        onChange={(e) => onSelect(e.target.value)}
        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 focus:border-violet-500 focus:outline-none"
      >
        <option value="">Select {label.toLowerCase()} station</option>
        {groupedByLine.map((group) => (
          <optgroup key={group.lineId} label={group.lineLabel}>
            {group.stations.map((station) => {
              const isSameAsOther = station.stationId === disabledStationId;
              return (
                <option
                  key={`${group.lineId}:${station.stationId}`}
                  value={station.stationId}
                  disabled={isSameAsOther}
                >
                  {station.name}
                  {station.lines.length > 1 ? ` (${station.lines.join(' / ')})` : ''}
                  {isSameAsOther ? ' — Already selected' : ''}
                </option>
              );
            })}
          </optgroup>
        ))}
      </select>

      {filteredStations.length === 0 && (
        <p className="text-xs text-slate-400">No matching operational stations found.</p>
      )}

      {selectedStationId && (
        <div className="flex flex-wrap gap-1.5">
          {stations
            .find((s) => s.stationId === selectedStationId)
            ?.lines.map((lineId) => (
              <span
                key={lineId}
                className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${LINE_BADGE_STYLES[lineId]}`}
              >
                {lineId}
              </span>
            ))}
        </div>
      )}
    </div>
  );
}
