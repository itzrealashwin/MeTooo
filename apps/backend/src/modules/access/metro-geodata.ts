import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type MetroLineId = 'PURPLE' | 'AQUA';

export interface GeoJsonPolygon {
  type: 'Polygon';
  coordinates: number[][][];
}

export interface GeoJsonLineString {
  type: 'LineString';
  coordinates: number[][];
}

export interface MetroLineConfig {
  lineId: MetroLineId;
  name: string;
  corridorDescription: string;
}

export interface StationGeofenceConfig {
  stationId: string;
  name: string;
  lineId: MetroLineId;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  active: boolean;
  polygon?: GeoJsonPolygon;
}

export interface RouteCorridorConfig {
  corridorId: string;
  lineId: MetroLineId;
  active: boolean;
  bufferMeters?: number;
  geometry: GeoJsonLineString | GeoJsonPolygon;
}

export interface PuneMetroGeodata {
  lines: MetroLineConfig[];
  stations: StationGeofenceConfig[];
  corridors: RouteCorridorConfig[];
}

const currentDir = dirname(fileURLToPath(import.meta.url));
const localGeodataPath = join(currentDir, 'geodata', 'pune-metro.geodata.json');
const sourceFallbackPath = resolve(
  currentDir,
  '..',
  '..',
  '..',
  'src',
  'modules',
  'access',
  'geodata',
  'pune-metro.geodata.json',
);

let cachedGeodata: PuneMetroGeodata | null = null;

export function loadPuneMetroGeodata(): PuneMetroGeodata {
  if (!cachedGeodata) {
    const targetPath = existsSync(localGeodataPath) ? localGeodataPath : sourceFallbackPath;
    const raw = readFileSync(targetPath, 'utf8');
    cachedGeodata = JSON.parse(raw) as PuneMetroGeodata;
  }
  return cachedGeodata;
}
