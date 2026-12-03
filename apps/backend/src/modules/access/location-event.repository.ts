import mongoose from 'mongoose';
import {
  LocationVerificationEventModel,
  type LocationEventResultCode,
} from './location-verification-event.model.js';
import type { MetroLineId } from './metro-geodata.js';
import type { VerificationType } from './metro-presence-verification.service.js';

export interface RecordLocationEventInput {
  sessionId: string;
  verificationType: VerificationType;
  resultCode: LocationEventResultCode;
  lineId: MetroLineId | null;
  stationId: string | null;
  createdAt: Date;
  expiresAt: Date;
}

export interface LocationEventRepository {
  recordEvent(input: RecordLocationEventInput): Promise<void>;
}

export class MongooseLocationEventRepository implements LocationEventRepository {
  async recordEvent(input: RecordLocationEventInput): Promise<void> {
    if (mongoose.connection.readyState !== 1) {
      return;
    }

    await LocationVerificationEventModel.create({
      sessionId: input.sessionId,
      verificationType: input.verificationType,
      resultCode: input.resultCode,
      lineId: input.lineId,
      stationId: input.stationId,
      createdAt: input.createdAt,
      expiresAt: input.expiresAt,
    });
  }
}
