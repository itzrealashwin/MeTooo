import { AppError } from '../../shared/errors/app-error.js';
import type {
  MetroLineId,
  MetroLineInfo,
  MetroStation,
  RouteLegPreview,
  RoutePreviewResult,
} from './metro.types.js';

interface GraphStep {
  stationId: string;
  lineId: MetroLineId;
}

interface SearchState {
  stationId: string;
  lineId: MetroLineId;
  transfers: number;
  stops: number;
  path: GraphStep[];
}

interface LineTerminal {
  minStation: MetroStation;
  maxStation: MetroStation;
}

function buildLineTerminals(stations: MetroStation[]): Map<MetroLineId, LineTerminal> {
  const byLine = new Map<MetroLineId, MetroStation[]>();

  for (const station of stations) {
    if (station.operationalStatus !== 'OPEN') {
      continue;
    }
    for (const lineId of station.lines) {
      const seq = station.sequenceByLine[lineId];
      if (seq === undefined) {
        continue;
      }
      const list = byLine.get(lineId) ?? [];
      list.push(station);
      byLine.set(lineId, list);
    }
  }

  const terminals = new Map<MetroLineId, LineTerminal>();
  for (const [lineId, lineStations] of byLine.entries()) {
    lineStations.sort(
      (a, b) => (a.sequenceByLine[lineId] ?? 0) - (b.sequenceByLine[lineId] ?? 0),
    );
    const first = lineStations[0];
    const last = lineStations[lineStations.length - 1];
    if (first && last) {
      terminals.set(lineId, { minStation: first, maxStation: last });
    }
  }

  return terminals;
}

function buildAdjacencyByLine(
  stations: MetroStation[],
): Map<MetroLineId, Map<string, string[]>> {
  const adjacency = new Map<MetroLineId, Map<string, string[]>>();
  const byLine = new Map<MetroLineId, MetroStation[]>();

  for (const station of stations) {
    if (station.operationalStatus !== 'OPEN') {
      continue;
    }
    for (const lineId of station.lines) {
      if (station.sequenceByLine[lineId] === undefined) {
        continue;
      }
      const list = byLine.get(lineId) ?? [];
      list.push(station);
      byLine.set(lineId, list);
    }
  }

  for (const [lineId, lineStations] of byLine.entries()) {
    lineStations.sort(
      (a, b) => (a.sequenceByLine[lineId] ?? 0) - (b.sequenceByLine[lineId] ?? 0),
    );

    const lineAdj = new Map<string, string[]>();
    for (let i = 0; i < lineStations.length; i += 1) {
      const curr = lineStations[i]!;
      const neighbors: string[] = [];
      const prev = lineStations[i - 1];
      const next = lineStations[i + 1];
      if (prev) neighbors.push(prev.stationId);
      if (next) neighbors.push(next.stationId);
      lineAdj.set(curr.stationId, neighbors);
    }
    adjacency.set(lineId, lineAdj);
  }

  return adjacency;
}

function compareCost(
  a: { transfers: number; stops: number },
  b: { transfers: number; stops: number },
): number {
  if (a.transfers !== b.transfers) {
    return a.transfers - b.transfers;
  }
  return a.stops - b.stops;
}

function computeDirection(
  from: MetroStation,
  to: MetroStation,
  lineId: MetroLineId,
  terminals: Map<MetroLineId, LineTerminal>,
  lineName: string,
): string {
  const fromSeq = from.sequenceByLine[lineId];
  const toSeq = to.sequenceByLine[lineId];
  const terminal = terminals.get(lineId);

  if (fromSeq !== undefined && toSeq !== undefined && terminal) {
    const target = toSeq >= fromSeq ? terminal.maxStation : terminal.minStation;
    return `Towards ${target.name}`;
  }

  return `${lineName} towards ${to.name}`;
}

export function calculateShortestMetroRoute(options: {
  stations: MetroStation[];
  lines: Record<MetroLineId, MetroLineInfo>;
  routeVersion: string;
  fromStationId: string;
  toStationId: string;
}): RoutePreviewResult {
  const { stations, lines, routeVersion, fromStationId, toStationId } = options;

  if (fromStationId === toStationId) {
    throw AppError.badRequest(
      'Boarding and destination stations must be different',
      'SAME_STATION_SELECTED',
    );
  }

  const stationMap = new Map<string, MetroStation>(
    stations.map((station) => [station.stationId, station]),
  );

  const fromStation = stationMap.get(fromStationId);
  if (!fromStation) {
    throw AppError.badRequest(`Unknown boarding station: ${fromStationId}`, 'STATION_NOT_FOUND');
  }
  if (fromStation.operationalStatus !== 'OPEN') {
    throw AppError.badRequest(
      `Boarding station ${fromStation.name} is currently ${fromStation.operationalStatus}`,
      'STATION_NOT_OPERATIONAL',
    );
  }

  const toStation = stationMap.get(toStationId);
  if (!toStation) {
    throw AppError.badRequest(`Unknown destination station: ${toStationId}`, 'STATION_NOT_FOUND');
  }
  if (toStation.operationalStatus !== 'OPEN') {
    throw AppError.badRequest(
      `Destination station ${toStation.name} is currently ${toStation.operationalStatus}`,
      'STATION_NOT_OPERATIONAL',
    );
  }

  const adjacencyByLine = buildAdjacencyByLine(stations);
  const terminals = buildLineTerminals(stations);

  // Dijkstra over (stationId, lineId) minimizing (transfers, stops)
  const queue: SearchState[] = [];
  const bestCost = new Map<string, { transfers: number; stops: number }>();

  for (const lineId of fromStation.lines) {
    const state: SearchState = {
      stationId: fromStation.stationId,
      lineId,
      transfers: 0,
      stops: 0,
      path: [{ stationId: fromStation.stationId, lineId }],
    };
    queue.push(state);
    bestCost.set(`${fromStation.stationId}:${lineId}`, { transfers: 0, stops: 0 });
  }

  let bestSolution: SearchState | null = null;

  while (queue.length > 0) {
    queue.sort(compareCost);
    const current = queue.shift()!;
    const currentKey = `${current.stationId}:${current.lineId}`;
    const recorded = bestCost.get(currentKey);

    if (recorded && compareCost(current, recorded) > 0) {
      continue;
    }

    if (current.stationId === toStationId) {
      bestSolution = current;
      break;
    }

    // 1. Move to adjacent stations on the same line (cost: +0 transfers, +1 stop)
    const neighbors = adjacencyByLine.get(current.lineId)?.get(current.stationId) ?? [];
    for (const nextStationId of neighbors) {
      const nextCost = { transfers: current.transfers, stops: current.stops + 1 };
      const nextKey = `${nextStationId}:${current.lineId}`;
      const prevBest = bestCost.get(nextKey);

      if (!prevBest || compareCost(nextCost, prevBest) < 0) {
        bestCost.set(nextKey, nextCost);
        queue.push({
          stationId: nextStationId,
          lineId: current.lineId,
          ...nextCost,
          path: [...current.path, { stationId: nextStationId, lineId: current.lineId }],
        });
      }
    }

    // 2. Transfer to another line at current station if it supports multiple OPEN lines
    const currStation = stationMap.get(current.stationId);
    if (currStation && currStation.lines.length > 1) {
      for (const nextLineId of currStation.lines) {
        if (nextLineId === current.lineId) {
          continue;
        }
        const hasLineNeighbors =
          (adjacencyByLine.get(nextLineId)?.get(current.stationId)?.length ?? 0) > 0;
        if (!hasLineNeighbors) {
          continue;
        }

        const nextCost = { transfers: current.transfers + 1, stops: current.stops };
        const nextKey = `${current.stationId}:${nextLineId}`;
        const prevBest = bestCost.get(nextKey);

        if (!prevBest || compareCost(nextCost, prevBest) < 0) {
          bestCost.set(nextKey, nextCost);
          queue.push({
            stationId: current.stationId,
            lineId: nextLineId,
            ...nextCost,
            // Replace line on the interchange step so segments split cleanly at interchange
            path: [...current.path, { stationId: current.stationId, lineId: nextLineId }],
          });
        }
      }
    }
  }

  if (!bestSolution) {
    throw AppError.badRequest(
      `No operational metro route found between ${fromStation.name} and ${toStation.name}`,
      'ROUTE_NOT_FOUND',
    );
  }

  // Group path steps by contiguous lineId into legs
  const rawSegments: Array<{ lineId: MetroLineId; stationIds: string[] }> = [];
  for (const step of bestSolution.path) {
    const lastSeg = rawSegments[rawSegments.length - 1];
    if (!lastSeg || lastSeg.lineId !== step.lineId) {
      rawSegments.push({ lineId: step.lineId, stationIds: [step.stationId] });
    } else if (lastSeg.stationIds[lastSeg.stationIds.length - 1] !== step.stationId) {
      lastSeg.stationIds.push(step.stationId);
    }
  }

  // Filter out any 1-station zero-move segments (can occur if start station is an interchange)
  const effectiveSegments = rawSegments.filter((seg) => seg.stationIds.length > 1);

  const legs: RouteLegPreview[] = effectiveSegments.map((seg, idx) => {
    const legFrom = stationMap.get(seg.stationIds[0]!)!;
    const legTo = stationMap.get(seg.stationIds[seg.stationIds.length - 1]!)!;
    const lineInfo = lines[seg.lineId];
    const hasNextLeg = idx < effectiveSegments.length - 1;

    return {
      legIndex: idx,
      lineId: seg.lineId,
      lineName: lineInfo.name,
      direction: computeDirection(legFrom, legTo, seg.lineId, terminals, lineInfo.name),
      fromStationId: legFrom.stationId,
      fromStationName: legFrom.name,
      toStationId: legTo.stationId,
      toStationName: legTo.name,
      ...(hasNextLeg
        ? {
            interchangeStationId: legTo.stationId,
            interchangeStationName: legTo.name,
          }
        : {}),
      stopCount: seg.stationIds.length - 1,
      stationIds: seg.stationIds,
    };
  });

  const interchangeStations = legs
    .filter((leg) => leg.interchangeStationId && leg.interchangeStationName)
    .map((leg) => ({
      stationId: leg.interchangeStationId!,
      name: leg.interchangeStationName!,
    }));

  return {
    routeVersion,
    fromStation,
    toStation,
    isDirect: legs.length === 1,
    transferCount: Math.max(0, legs.length - 1),
    totalStops: legs.reduce((sum, leg) => sum + leg.stopCount, 0),
    interchangeStations,
    legs,
  };
}
