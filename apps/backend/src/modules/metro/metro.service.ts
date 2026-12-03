import mongoose from 'mongoose';
import { calculateShortestMetroRoute } from './metro.graph.js';
import { MetroNetworkMetaModel, StationModel } from './metro.model.js';
import { PUNE_METRO_SEED } from './metro.seed.js';
import type {
  MetroLineId,
  MetroNetworkDataset,
  MetroStation,
  RoutePreviewResult,
} from './metro.types.js';

export interface MetroRepository {
  getAllStations(): Promise<{ routeVersion: string; stations: MetroStation[] }>;
}

export class MongooseMetroRepository implements MetroRepository {
  async getAllStations(): Promise<{ routeVersion: string; stations: MetroStation[] }> {
    if (mongoose.connection.readyState !== 1) {
      return {
        routeVersion: PUNE_METRO_SEED.routeVersion,
        stations: PUNE_METRO_SEED.stations,
      };
    }

    const [docs, meta] = await Promise.all([
      StationModel.find().lean(),
      MetroNetworkMetaModel.findOne({ networkKey: 'PUNE_METRO' }).lean(),
    ]);
    if (docs.length === 0) {
      return {
        routeVersion: PUNE_METRO_SEED.routeVersion,
        stations: PUNE_METRO_SEED.stations,
      };
    }

    const stations: MetroStation[] = docs.map((doc) => ({
      stationId: doc.stationId,
      name: doc.name,
      lines: doc.lines as MetroLineId[],
      sequenceByLine: (doc.sequenceByLine ?? {}) as Partial<Record<MetroLineId, number>>,
      coordinates: {
        lat: doc.coordinates?.lat ?? 0,
        lng: doc.coordinates?.lng ?? 0,
      },
      geofenceRadiusMeters: doc.geofenceRadiusMeters ?? 150,
      operationalStatus: doc.operationalStatus as MetroStation['operationalStatus'],
      interchanges: (doc.interchanges ?? []).map((item: { stationId: string; lines: string[] }) => ({
        stationId: item.stationId,
        lines: item.lines as MetroLineId[],
      })),
    }));

    return {
      routeVersion: meta?.routeVersion ?? docs[0]?.routeVersion ?? PUNE_METRO_SEED.routeVersion,
      stations,
    };
  }
}

export class InMemoryMetroRepository implements MetroRepository {
  private readonly dataset: MetroNetworkDataset;

  constructor(dataset: MetroNetworkDataset = PUNE_METRO_SEED) {
    this.dataset = dataset;
  }

  async getAllStations(): Promise<{ routeVersion: string; stations: MetroStation[] }> {
    return {
      routeVersion: this.dataset.routeVersion,
      stations: this.dataset.stations,
    };
  }
}

export class MetroService {
  private readonly repository: MetroRepository;

  constructor(repository: MetroRepository = new MongooseMetroRepository()) {
    this.repository = repository;
  }

  async listOpenStations(filters?: {
    q?: string;
    line?: MetroLineId;
  }): Promise<{
    routeVersion: string;
    lines: MetroNetworkDataset['lines'];
    stations: MetroStation[];
  }> {
    const { routeVersion, stations } = await this.repository.getAllStations();
    const query = filters?.q?.toLowerCase();
    const lineFilter = filters?.line;

    const openStations = stations
      .filter((station) => station.operationalStatus === 'OPEN')
      .filter((station) => !lineFilter || station.lines.includes(lineFilter))
      .filter(
        (station) =>
          !query ||
          station.name.toLowerCase().includes(query) ||
          station.stationId.toLowerCase().includes(query),
      )
      .sort((a, b) => a.name.localeCompare(b.name));

    return {
      routeVersion,
      lines: PUNE_METRO_SEED.lines,
      stations: openStations,
    };
  }

  async previewRoute(fromStationId: string, toStationId: string): Promise<RoutePreviewResult> {
    const { routeVersion, stations } = await this.repository.getAllStations();

    return calculateShortestMetroRoute({
      stations,
      lines: PUNE_METRO_SEED.lines,
      routeVersion,
      fromStationId,
      toStationId,
    });
  }
}
