import { AppError } from '../../shared/errors/app-error.js';
import {
  DEFAULT_PROHIBITED_TERMS,
  parseProhibitedTerms,
  validateDisplayName,
} from './display-name.validator.js';
import {
  PendingRoomContextAvailabilityPort,
  type NicknameAvailabilityPort,
  type NicknameAvailabilityStatus,
} from './nickname-availability.port.js';

export interface ValidatedPassengerEntryResult {
  displayName: string;
  normalizedName: string;
  isValid: true;
  availabilityStatus: NicknameAvailabilityStatus;
}

export class PassengerEntryService {
  private readonly prohibitedTerms: readonly string[];
  private readonly availabilityPort: NicknameAvailabilityPort;

  constructor(options?: {
    extraProhibitedTermsRaw?: string;
    prohibitedTerms?: readonly string[];
    availabilityPort?: NicknameAvailabilityPort;
  }) {
    if (options?.prohibitedTerms) {
      this.prohibitedTerms = options.prohibitedTerms;
    } else {
      const extraTerms = options?.extraProhibitedTermsRaw
        ? parseProhibitedTerms(options.extraProhibitedTermsRaw)
        : [];
      this.prohibitedTerms = [...DEFAULT_PROHIBITED_TERMS, ...extraTerms];
    }

    this.availabilityPort = options?.availabilityPort ?? new PendingRoomContextAvailabilityPort();
  }

  async validateEntryDisplayName(rawName: string): Promise<ValidatedPassengerEntryResult> {
    const validation = validateDisplayName(rawName, {
      prohibitedTerms: this.prohibitedTerms,
    });

    if (!validation.valid) {
      throw AppError.badRequest(validation.message, validation.code);
    }

    const availability = await this.availabilityPort.checkAvailability(validation.normalizedName);
    if (!availability.available) {
      throw AppError.badRequest(
        'That display name is already taken on this train. Please pick another.',
        'DISPLAY_NAME_TAKEN',
      );
    }

    return {
      displayName: validation.displayName,
      normalizedName: validation.normalizedName,
      isValid: true,
      availabilityStatus: availability.status,
    };
  }
}
