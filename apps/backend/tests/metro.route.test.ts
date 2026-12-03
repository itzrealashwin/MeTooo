import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { InMemoryJourneyRepository } from '../src/modules/journey/journey.repository.js';
import { JourneyService } from '../src/modules/journey/journey.service.js';
import { calculateShortestMetroRoute } from '../src/modules/metro/metro.graph.js';
import { PUNE_METRO_SEED } from '../src/modules/metro/metro.seed.js';
import { InMemoryMetroRepository, MetroService } from '../src/modules/metro/metro.service.js';

function createTestApp() {
  const env = parseEnv({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/metooo_test',
    LOG_LEVEL: 'silent',
  });
  const logger = createLogger({ level: 'silent', nodeEnv: 'test' });
  const metroService = new MetroService(new InMemoryMetroRepository(PUNE_METRO_SEED));
  const journeyService = new JourneyService({
    metroService,
    repository: new InMemoryJourneyRepository(),
  });

  return createApp({ env, logger, metroService, journeyService });
}

describe('Metro route graph & API', () => {
  it('calculates a direct single-leg route on the Purple Line', () => {
    const route = calculateShortestMetroRoute({
      stations: PUNE_METRO_SEED.stations,
      lines: PUNE_METRO_SEED.lines,
      routeVersion: PUNE_METRO_SEED.routeVersion,
      fromStationId: 'PCMC',
      toStationId: 'SWARGATE',
    });

    expect(route.isDirect).toBe(true);
    expect(route.transferCount).toBe(0);
    expect(route.legs).toHaveLength(1);
    expect(route.legs[0]?.lineId).toBe('PURPLE');
    expect(route.legs[0]?.direction).toBe('Towards Swargate');
  });

  it('calculates a 1-interchange route from Purple Line to Aqua Line via District Court', () => {
    const route = calculateShortestMetroRoute({
      stations: PUNE_METRO_SEED.stations,
      lines: PUNE_METRO_SEED.lines,
      routeVersion: PUNE_METRO_SEED.routeVersion,
      fromStationId: 'PCMC',
      toStationId: 'VANAZ',
    });

    expect(route.isDirect).toBe(false);
    expect(route.transferCount).toBe(1);
    expect(route.interchangeStations).toEqual([
      { stationId: 'DISTRICT_COURT', name: 'District Court (Civil Court)' },
    ]);
    expect(route.legs).toHaveLength(2);
    expect(route.legs[0]?.lineId).toBe('PURPLE');
    expect(route.legs[0]?.toStationId).toBe('DISTRICT_COURT');
    expect(route.legs[1]?.lineId).toBe('AQUA');
    expect(route.legs[1]?.fromStationId).toBe('DISTRICT_COURT');
    expect(route.legs[1]?.toStationId).toBe('VANAZ');
  });

  it('rejects CLOSED and UNDER_CONSTRUCTION stations', () => {
    expect(() =>
      calculateShortestMetroRoute({
        stations: PUNE_METRO_SEED.stations,
        lines: PUNE_METRO_SEED.lines,
        routeVersion: PUNE_METRO_SEED.routeVersion,
        fromStationId: 'NIGDI',
        toStationId: 'PCMC',
      }),
    ).toThrow(/CLOSED/);

    expect(() =>
      calculateShortestMetroRoute({
        stations: PUNE_METRO_SEED.stations,
        lines: PUNE_METRO_SEED.lines,
        routeVersion: PUNE_METRO_SEED.routeVersion,
        fromStationId: 'PCMC',
        toStationId: 'MAAN',
      }),
    ).toThrow(/UNDER_CONSTRUCTION/);
  });

  it('rejects same-station routes', () => {
    expect(() =>
      calculateShortestMetroRoute({
        stations: PUNE_METRO_SEED.stations,
        lines: PUNE_METRO_SEED.lines,
        routeVersion: PUNE_METRO_SEED.routeVersion,
        fromStationId: 'PCMC',
        toStationId: 'PCMC',
      }),
    ).toThrow(/different/);
  });

  it('GET /api/metro/stations returns only OPEN stations', async () => {
    const app = createTestApp();
    const res = await request(app).get('/api/metro/stations');

    expect(res.status).toBe(200);
    const stationIds = (res.body.data.stations as Array<{ stationId: string }>).map(
      (s) => s.stationId,
    );
    expect(stationIds).toContain('PCMC');
    expect(stationIds).toContain('VANAZ');
    expect(stationIds).not.toContain('NIGDI');
    expect(stationIds).not.toContain('MAAN');
  });

  it('GET /api/metro/routes/preview validates same-station and closed-station requests', async () => {
    const app = createTestApp();

    const sameRes = await request(app).get('/api/metro/routes/preview?from=PCMC&to=PCMC');
    expect(sameRes.status).toBe(400);

    const closedRes = await request(app).get('/api/metro/routes/preview?from=NIGDI&to=PCMC');
    expect(closedRes.status).toBe(400);
    expect(closedRes.body.error.code).toBe('STATION_NOT_OPERATIONAL');

    const okRes = await request(app).get('/api/metro/routes/preview?from=PCMC&to=VANAZ');
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.transferCount).toBe(1);
  });
});
