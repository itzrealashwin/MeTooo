import {
  loadPuneMetroGeodata,
  type GeoJsonPolygon,
  type MetroLineId,
  type PuneMetroGeodata,
} from './metro-geodata.js';

export type VerificationType = 'STATION' | 'ROUTE_CORRIDOR' | 'NONE';

export type VerificationReasonCode =
  | 'WITHIN_STATION_GEOFENCE'
  | 'WITHIN_ROUTE_CORRIDOR'
  | 'OUTSIDE_APPROVED_AREA'
  | 'LOCATION_TOO_INACCURATE'
  | 'LOCATION_STALE'
  | 'LOCATION_UNAVAILABLE'
  | 'INVALID_COORDINATES';

export interface LocationReadingInput {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
}

export interface MetroVerificationPolicy {
  geofenceEnabled: boolean;
  maxAccuracyMeters: number;
  maxAgeMs: number;
  futureToleranceMs: number;
}

export interface MetroPresenceVerificationResult {
  verified: boolean;
  verificationType: VerificationType;
  stationId: string | null;
  stationName: string | null;
  lineId: MetroLineId | null;
  reasonCode: VerificationReasonCode;
}

const EARTH_RADIUS_METERS = 6_371_000;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Computes great-circle Haversine distance in meters between two WGS84 coordinates.
 */
export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const rLat1 = toRadians(lat1);
  const rLat2 = toRadians(lat2);

  const a = Math.sin(dLat / 2) ** 2 + Math.cos(rLat1) * Math.cos(rLat2) * Math.sin(dLon / 2) ** 2;

  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Ray-casting check against a GeoJSON Polygon (`[longitude, latitude]` ring order).
 */
export function isPointInGeoJsonPolygon(
  latitude: number,
  longitude: number,
  polygon: GeoJsonPolygon,
): boolean {
  const outerRing = polygon.coordinates[0];
  if (!outerRing || outerRing.length < 3) {
    return false;
  }

  let inside = false;
  for (let i = 0, j = outerRing.length - 1; i < outerRing.length; j = i++) {
    const xi = outerRing[i]![0]!;
    const yi = outerRing[i]![1]!;
    const xj = outerRing[j]![0]!;
    const yj = outerRing[j]![1]!;

    const intersects =
      yi > latitude !== yj > latitude &&
      longitude < ((xj - xi) * (latitude - yi)) / (yj - yi + Number.EPSILON) + xi;

    if (intersects) {
      inside = !inside;
    }
  }

  return inside;
}

/**
 * Shortest distance in meters from `(lat, lon)` to a GeoJSON LineString segment
 * using equirectangular local-tangent projection (accurate at city transit scales).
 */
export function distanceToLineStringMeters(
  latitude: number,
  longitude: number,
  coordinates: number[][],
): number {
  if (coordinates.length === 0) {
    return Number.POSITIVE_INFINITY;
  }
  if (coordinates.length === 1) {
    const [lon, lat] = coordinates[0]!;
    return haversineDistanceMeters(latitude, longitude, lat!, lon!);
  }

  const refLatRad = toRadians(latitude);
  const cosRefLat = Math.cos(refLatRad);

  const project = (lat: number, lon: number): [number, number] => [
    toRadians(lon - longitude) * cosRefLat * EARTH_RADIUS_METERS,
    toRadians(lat - latitude) * EARTH_RADIUS_METERS,
  ];

  let minDistance = Number.POSITIVE_INFINITY;

  for (let i = 0; i < coordinates.length - 1; i++) {
    const [lonA, latA] = coordinates[i]!;
    const [lonB, latB] = coordinates[i + 1]!;
    const [ax, ay] = project(latA!, lonA!);
    const [bx, by] = project(latB!, lonB!);

    const dx = bx - ax;
    const dy = by - ay;
    const lenSq = dx * dx + dy * dy;

    let t = 0;
    if (lenSq > 0) {
      t = Math.max(0, Math.min(1, (-ax * dx - ay * dy) / lenSq));
    }

    const closestX = ax + t * dx;
    const closestY = ay + t * dy;
    const dist = Math.hypot(closestX, closestY);
    if (dist < minDistance) {
      minDistance = dist;
    }
  }

  return minDistance;
}

export class MetroPresenceVerificationService {
  private readonly geodata: PuneMetroGeodata;
  private readonly policy: MetroVerificationPolicy;

  constructor(options: { geodata?: PuneMetroGeodata; policy: MetroVerificationPolicy }) {
    this.geodata = options.geodata ?? loadPuneMetroGeodata();
    this.policy = options.policy;
  }

  verifyCoordinates(
    reading: LocationReadingInput,
    now: Date = new Date(),
  ): MetroPresenceVerificationResult {
    const { latitude, longitude, accuracy, timestamp } = reading;

    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      !Number.isFinite(accuracy) ||
      !Number.isFinite(timestamp) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180 ||
      accuracy < 0 ||
      timestamp <= 0
    ) {
      return {
        verified: false,
        verificationType: 'NONE',
        stationId: null,
        stationName: null,
        lineId: null,
        reasonCode: 'INVALID_COORDINATES',
      };
    }

    const nowMs = now.getTime();
    if (timestamp - nowMs > this.policy.futureToleranceMs) {
      return {
        verified: false,
        verificationType: 'NONE',
        stationId: null,
        stationName: null,
        lineId: null,
        reasonCode: 'INVALID_COORDINATES',
      };
    }

    if (nowMs - timestamp > this.policy.maxAgeMs) {
      return {
        verified: false,
        verificationType: 'NONE',
        stationId: null,
        stationName: null,
        lineId: null,
        reasonCode: 'LOCATION_STALE',
      };
    }

    if (accuracy > this.policy.maxAccuracyMeters) {
      return {
        verified: false,
        verificationType: 'NONE',
        stationId: null,
        stationName: null,
        lineId: null,
        reasonCode: 'LOCATION_TOO_INACCURATE',
      };
    }

    if (!this.policy.geofenceEnabled) {
      return {
        verified: true,
        verificationType: 'STATION',
        stationId: 'geofence-disabled-dev',
        stationName: 'Development Bypass',
        lineId: 'PURPLE',
        reasonCode: 'WITHIN_STATION_GEOFENCE',
      };
    }

    // 1. Check active Station Geofences first (pick nearest matching station).
    let bestStation: {
      stationId: string;
      name: string;
      lineId: MetroLineId;
      distance: number;
    } | null = null;

    for (const station of this.geodata.stations) {
      if (!station.active) {
        continue;
      }

      const distance = haversineDistanceMeters(
        latitude,
        longitude,
        station.latitude,
        station.longitude,
      );

      const matched = station.polygon
        ? isPointInGeoJsonPolygon(latitude, longitude, station.polygon)
        : distance <= station.radiusMeters;

      if (matched && (!bestStation || distance < bestStation.distance)) {
        bestStation = {
          stationId: station.stationId,
          name: station.name,
          lineId: station.lineId,
          distance,
        };
      }
    }

    if (bestStation) {
      return {
        verified: true,
        verificationType: 'STATION',
        stationId: bestStation.stationId,
        stationName: bestStation.name,
        lineId: bestStation.lineId,
        reasonCode: 'WITHIN_STATION_GEOFENCE',
      };
    }

    // 2. Check active Route Corridors (GeoJSON Polygon or buffered LineString).
    let bestCorridor: { lineId: MetroLineId; distance: number } | null = null;

    for (const corridor of this.geodata.corridors) {
      if (!corridor.active) {
        continue;
      }

      if (corridor.geometry.type === 'Polygon') {
        if (isPointInGeoJsonPolygon(latitude, longitude, corridor.geometry)) {
          bestCorridor = { lineId: corridor.lineId, distance: 0 };
          break;
        }
        continue;
      }

      const buffer = corridor.bufferMeters ?? 300;
      const distance = distanceToLineStringMeters(
        latitude,
        longitude,
        corridor.geometry.coordinates,
      );
      if (distance <= buffer && (!bestCorridor || distance < bestCorridor.distance)) {
        bestCorridor = { lineId: corridor.lineId, distance };
      }
    }

    if (bestCorridor) {
      return {
        verified: true,
        verificationType: 'ROUTE_CORRIDOR',
        stationId: null,
        stationName: null,
        lineId: bestCorridor.lineId,
        reasonCode: 'WITHIN_ROUTE_CORRIDOR',
      };
    }

    return {
      verified: false,
      verificationType: 'NONE',
      stationId: null,
      stationName: null,
      lineId: null,
      reasonCode: 'OUTSIDE_APPROVED_AREA',
    };
  }
}
