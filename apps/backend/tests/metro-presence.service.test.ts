import { describe, expect, it } from 'vitest';
import { MetroPresenceVerificationService } from '../src/modules/access/metro-presence-verification.service.js';

describe('MetroPresenceVerificationService', () => {
  const now = new Date('2026-06-01T10:00:00.000Z');
  const service = new MetroPresenceVerificationService({
    policy: {
      geofenceEnabled: true,
      maxAccuracyMeters: 150,
      maxAgeMs: 30_000,
      futureToleranceMs: 10_000,
    },
  });

  it('verifies coordinates inside an active Pune Metro station geofence', () => {
    // Shivaji Nagar (Purple Line)
    const purpleResult = service.verifyCoordinates(
      {
        latitude: 18.5313,
        longitude: 73.8541,
        accuracy: 20,
        timestamp: now.getTime() - 2_000,
      },
      now,
    );

    expect(purpleResult).toEqual({
      verified: true,
      verificationType: 'STATION',
      stationId: 'purple-shivaji-nagar',
      stationName: 'Shivaji Nagar',
      lineId: 'PURPLE',
      reasonCode: 'WITHIN_STATION_GEOFENCE',
    });

    // Vanaz (Aqua Line)
    const aquaResult = service.verifyCoordinates(
      {
        latitude: 18.5072,
        longitude: 73.8053,
        accuracy: 25,
        timestamp: now.getTime() - 1_000,
      },
      now,
    );

    expect(aquaResult).toEqual({
      verified: true,
      verificationType: 'STATION',
      stationId: 'aqua-vanaz',
      stationName: 'Vanaz',
      lineId: 'AQUA',
      reasonCode: 'WITHIN_STATION_GEOFENCE',
    });
  });

  it('verifies coordinates along a Pune Metro route corridor between stations', () => {
    // Midpoint between Kasarwadi (18.5956, 73.8210) and Phugewadi (18.5833, 73.8252) (>250m from both)
    const result = service.verifyCoordinates(
      {
        latitude: 18.58945,
        longitude: 73.8231,
        accuracy: 30,
        timestamp: now.getTime() - 3_000,
      },
      now,
    );

    expect(result).toEqual({
      verified: true,
      verificationType: 'ROUTE_CORRIDOR',
      stationId: null,
      stationName: null,
      lineId: 'PURPLE',
      reasonCode: 'WITHIN_ROUTE_CORRIDOR',
    });
  });

  it('rejects coordinates outside all approved Pune Metro areas', () => {
    const result = service.verifyCoordinates(
      {
        latitude: 19.076, // Mumbai
        longitude: 72.8777,
        accuracy: 15,
        timestamp: now.getTime() - 1_000,
      },
      now,
    );

    expect(result).toEqual({
      verified: false,
      verificationType: 'NONE',
      stationId: null,
      stationName: null,
      lineId: null,
      reasonCode: 'OUTSIDE_APPROVED_AREA',
    });
  });

  it('rejects invalid latitude and longitude ranges', () => {
    expect(
      service.verifyCoordinates(
        { latitude: 95, longitude: 73.85, accuracy: 20, timestamp: now.getTime() },
        now,
      ).reasonCode,
    ).toBe('INVALID_COORDINATES');

    expect(
      service.verifyCoordinates(
        { latitude: 18.53, longitude: -185, accuracy: 20, timestamp: now.getTime() },
        now,
      ).reasonCode,
    ).toBe('INVALID_COORDINATES');
  });

  it('rejects poor GPS accuracy, stale timestamps, and future timestamps', () => {
    expect(
      service.verifyCoordinates(
        { latitude: 18.5312, longitude: 73.854, accuracy: 500, timestamp: now.getTime() },
        now,
      ).reasonCode,
    ).toBe('LOCATION_TOO_INACCURATE');

    expect(
      service.verifyCoordinates(
        {
          latitude: 18.5312,
          longitude: 73.854,
          accuracy: 20,
          timestamp: now.getTime() - 60_000,
        },
        now,
      ).reasonCode,
    ).toBe('LOCATION_STALE');

    expect(
      service.verifyCoordinates(
        {
          latitude: 18.5312,
          longitude: 73.854,
          accuracy: 20,
          timestamp: now.getTime() + 60_000,
        },
        now,
      ).reasonCode,
    ).toBe('INVALID_COORDINATES');
  });
});
