import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { InMemoryJourneyRepository } from '../src/modules/journey/journey.repository.js';
import { JourneyService } from '../src/modules/journey/journey.service.js';
import { PUNE_METRO_SEED } from '../src/modules/metro/metro.seed.js';
import { InMemoryMetroRepository, MetroService } from '../src/modules/metro/metro.service.js';

function setupJourneyTest() {
  const env = parseEnv({
    NODE_ENV: 'test',
    MONGODB_URI: 'mongodb://127.0.0.1:27017/metooo_test',
    LOG_LEVEL: 'silent',
    TRANSFER_TIMEOUT_MINUTES: '15',
  });
  const logger = createLogger({ level: 'silent', nodeEnv: 'test' });
  const metroService = new MetroService(new InMemoryMetroRepository(PUNE_METRO_SEED));
  const journeyService = new JourneyService({
    metroService,
    repository: new InMemoryJourneyRepository(),
    transferTimeoutMinutes: env.TRANSFER_TIMEOUT_MINUTES,
  });
  const app = createApp({ env, logger, metroService, journeyService });

  return { app, journeyService };
}

describe('Journey state machine, idempotency, and lifecycle APIs', () => {
  it('enforces single active journey, idempotency replay, and full interchange lifecycle', async () => {
    const { app, journeyService } = setupJourneyTest();
    const headers = { 'x-passenger-id': 'psg_test_1', 'x-metro-verified': 'true' };

    // 1. Create journey with Idempotency-Key
    const createRes1 = await request(app)
      .post('/api/journeys')
      .set({ ...headers, 'Idempotency-Key': 'idem-create-1' })
      .send({ fromStationId: 'PCMC', toStationId: 'VANAZ' });

    expect(createRes1.status).toBe(201);
    const journeyId = createRes1.body.data.journey.journeyId as string;
    expect(createRes1.body.data.journey.status).toBe('ACTIVE');
    expect(createRes1.body.data.journey.routeVersion).toBe(PUNE_METRO_SEED.routeVersion);
    expect(createRes1.body.data.journey.legs[0].status).toBe('WAITING_TO_BOARD');
    expect(createRes1.body.data.journey.legs[1].status).toBe('PLANNED');

    // 2. Idempotency replay returns same journey
    const createRes2 = await request(app)
      .post('/api/journeys')
      .set({ ...headers, 'Idempotency-Key': 'idem-create-1' })
      .send({ fromStationId: 'PCMC', toStationId: 'VANAZ' });

    expect(createRes2.status).toBe(201);
    expect(createRes2.body.data.replayed).toBe(true);
    expect(createRes2.body.data.journey.journeyId).toBe(journeyId);

    // 3. Second distinct active journey returns 409 Conflict
    const conflictCreate = await request(app)
      .post('/api/journeys')
      .set({ ...headers, 'Idempotency-Key': 'idem-create-2' })
      .send({ fromStationId: 'PCMC', toStationId: 'SWARGATE' });

    expect(conflictCreate.status).toBe(409);
    expect(conflictCreate.body.error.code).toBe('ACTIVE_JOURNEY_EXISTS');

    // 4. GET /api/journeys/current restores active journey
    const currentRes = await request(app).get('/api/journeys/current').set(headers);
    expect(currentRes.status).toBe(200);
    expect(currentRes.body.data.journey.journeyId).toBe(journeyId);

    // 5. Invalid transitions return 409: confirm transfer before interchange & complete before ACTIVE
    const invalidConfirm = await request(app)
      .post(`/api/journeys/${journeyId}/transfer/confirm`)
      .set(headers);
    expect(invalidConfirm.status).toBe(409);

    const invalidCompleteBeforeMatch = await request(app)
      .post(`/api/journeys/${journeyId}/complete`)
      .set(headers);
    expect(invalidCompleteBeforeMatch.status).toBe(409);
    expect(invalidCompleteBeforeMatch.body.error.code).toBe('INVALID_JOURNEY_COMPLETION');

    // 6. Module 3 assigns train to Leg 0
    const matchedLeg0 = await journeyService.assignTrainToActiveLeg(journeyId, 0, 'P-101');
    expect(matchedLeg0.legs[0]?.status).toBe('ACTIVE');
    expect(matchedLeg0.activeRoomId).toBe('train:PURPLE:P-101');

    // Assigning a train to an already ACTIVE leg returns 409
    await expect(
      journeyService.assignTrainToActiveLeg(journeyId, 0, 'P-102'),
    ).rejects.toMatchObject({ statusCode: 409, code: 'INVALID_LEG_TRANSITION' });

    // 7. Module 3 triggers interchange arrival at District Court
    const atInterchange = await journeyService.arriveAtInterchange(journeyId, 0);
    expect(atInterchange.status).toBe('IN_TRANSFER');
    expect(atInterchange.activeRoomId).toBeNull();
    expect(atInterchange.outsideMetroExempt).toBe(true);
    expect(atInterchange.legs[0]?.status).toBe('COMPLETED');
    expect(atInterchange.legs[1]?.status).toBe('TRANSFER_PENDING');

    // 8. Module 3 cannot assign Leg 1 train before explicit transfer confirmation
    await expect(
      journeyService.assignTrainToActiveLeg(journeyId, 1, 'A-202'),
    ).rejects.toMatchObject({ statusCode: 409, code: 'TRANSFER_CONFIRMATION_REQUIRED' });

    // 9. Passenger confirms transfer with Idempotency-Key
    const confirmRes1 = await request(app)
      .post(`/api/journeys/${journeyId}/transfer/confirm`)
      .set({ ...headers, 'Idempotency-Key': 'idem-transfer-1' });
    expect(confirmRes1.status).toBe(200);
    expect(confirmRes1.body.data.journey.legs[1].status).toBe('WAITING_FOR_NEXT_TRAIN');

    const confirmRes2 = await request(app)
      .post(`/api/journeys/${journeyId}/transfer/confirm`)
      .set({ ...headers, 'Idempotency-Key': 'idem-transfer-1' });
    expect(confirmRes2.status).toBe(200);
    expect(confirmRes2.body.data.replayed).toBe(true);

    // 10. Module 3 assigns train to Leg 1
    const matchedLeg1 = await journeyService.assignTrainToActiveLeg(journeyId, 1, 'A-202');
    expect(matchedLeg1.status).toBe('ACTIVE');
    expect(matchedLeg1.activeRoomId).toBe('train:AQUA:A-202');

    // 11. Complete journey at destination
    const completeRes = await request(app)
      .post(`/api/journeys/${journeyId}/complete`)
      .set(headers);
    expect(completeRes.status).toBe(200);
    expect(completeRes.body.data.journey.status).toBe('COMPLETED');
    expect(completeRes.body.data.journey.activeRoomId).toBeNull();

    // 12. Cancelling a completed journey returns 409
    const invalidCancel = await request(app)
      .post(`/api/journeys/${journeyId}/cancel`)
      .set(headers);
    expect(invalidCancel.status).toBe(409);
    expect(invalidCancel.body.error.code).toBe('JOURNEY_ALREADY_TERMINAL');
  });

  it('cancels an active journey and clears current journey', async () => {
    const { app } = setupJourneyTest();
    const headers = { 'x-passenger-id': 'psg_test_cancel' };

    const createRes = await request(app)
      .post('/api/journeys')
      .set(headers)
      .send({ fromStationId: 'PCMC', toStationId: 'SWARGATE' });
    const journeyId = createRes.body.data.journey.journeyId as string;

    const cancelRes = await request(app)
      .post(`/api/journeys/${journeyId}/cancel`)
      .set(headers);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.journey.status).toBe('CANCELLED');

    const currentRes = await request(app).get('/api/journeys/current').set(headers);
    expect(currentRes.body.data.journey).toBeNull();
  });

  it('supports PCMC -> District Court -> Maan transfer flow and rejects expired transfer windows', async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      MONGODB_URI: 'mongodb://127.0.0.1:27017/metooo_test',
      LOG_LEVEL: 'silent',
      TRANSFER_TIMEOUT_MINUTES: '15',
    });
    const logger = createLogger({ level: 'silent', nodeEnv: 'test' });
    const metroService = new MetroService(new InMemoryMetroRepository(PUNE_METRO_SEED));
    const repository = new InMemoryJourneyRepository();
    const journeyService = new JourneyService({
      metroService,
      repository,
      transferTimeoutMinutes: env.TRANSFER_TIMEOUT_MINUTES,
    });
    const app = createApp({ env, logger, metroService, journeyService });
    const headers = { 'x-passenger-id': 'psg_pink_transfer' };

    const createRes = await request(app)
      .post('/api/journeys')
      .set(headers)
      .send({ fromStationId: 'PCMC', toStationId: 'MAAN' });

    expect(createRes.status).toBe(201);
    const journeyId = createRes.body.data.journey.journeyId as string;
    expect(createRes.body.data.journey.legs[0].interchangeStationId).toBe('DISTRICT_COURT');
    expect(createRes.body.data.journey.legs[1].lineId).toBe('PINK');

    await journeyService.assignTrainToActiveLeg(journeyId, 0, 'P-301');
    const transferJourney = await journeyService.arriveAtInterchange(journeyId, 0);
    expect(transferJourney.status).toBe('IN_TRANSFER');
    expect(transferJourney.outsideMetroExempt).toBe(true);
    expect(transferJourney.transferExpiresAt).not.toBeNull();

    // Simulate expired transfer window
    await repository.save({
      ...transferJourney,
      transferExpiresAt: new Date(Date.now() - 60_000).toISOString(),
    });

    const expiredConfirmRes = await request(app)
      .post(`/api/journeys/${journeyId}/transfer/confirm`)
      .set(headers);
    expect(expiredConfirmRes.status).toBe(409);
    expect(expiredConfirmRes.body.error.code).toBe('TRANSFER_WINDOW_EXPIRED');

    // Passenger can still cancel after transfer timeout
    const cancelRes = await request(app)
      .post(`/api/journeys/${journeyId}/cancel`)
      .set(headers);
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.body.data.journey.status).toBe('CANCELLED');
  });
});
