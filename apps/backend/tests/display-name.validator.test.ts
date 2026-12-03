import { describe, expect, it } from 'vitest';
import {
  normalizeDisplayName,
  parseProhibitedTerms,
  validateDisplayName,
} from '../src/modules/passenger-entry/display-name.validator.js';

describe('Backend display-name validator & normalizer', () => {
  it('accepts a valid alphabetic display name with spaces', () => {
    const result = validateDisplayName('Aarav Patil');

    expect(result).toEqual({
      valid: true,
      displayName: 'Aarav Patil',
      normalizedName: 'aarav patil',
    });
  });

  it('rejects empty display names', () => {
    const result = validateDisplayName('');

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.code).toBe('DISPLAY_NAME_EMPTY');
    }
  });

  it('rejects whitespace-only display names', () => {
    const result = validateDisplayName('     ');

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.code).toBe('DISPLAY_NAME_EMPTY');
    }
  });

  it('enforces minimum length of 3 characters after trimming', () => {
    const result = validateDisplayName('  Ab  ');

    expect(result.valid).toBe(false);
    if (!result.valid) {
      expect(result.code).toBe('DISPLAY_NAME_TOO_SHORT');
    }
  });

  it('enforces maximum length of 24 characters after trimming', () => {
    const tooLong = 'Siddharth Deshmukh Rao Jr'; // 25 chars
    const exactMax = 'Siddharth Deshmukh Patel'; // 24 chars

    const failed = validateDisplayName(tooLong);
    expect(failed.valid).toBe(false);
    if (!failed.valid) {
      expect(failed.code).toBe('DISPLAY_NAME_TOO_LONG');
    }

    const passed = validateDisplayName(exactMax);
    expect(passed.valid).toBe(true);
  });

  it('trims leading/trailing whitespace and normalizes casing and spacing', () => {
    const result = validateDisplayName('   Priya   Deshmukh   ');

    expect(result).toEqual({
      valid: true,
      displayName: 'Priya Deshmukh',
      normalizedName: 'priya deshmukh',
    });
    expect(normalizeDisplayName('  PRIYA   deshmukh ')).toBe('priya deshmukh');
  });

  it('rejects unsupported characters such as digits, symbols, emojis, and tabs', () => {
    for (const bad of ['Aarav123', 'Aarav_Patil', 'Aarav!', 'Aarav🚇', 'Aarav\tPatil']) {
      const result = validateDisplayName(bad);
      expect(result.valid).toBe(false);
      if (!result.valid) {
        expect(result.code).toBe('DISPLAY_NAME_UNSUPPORTED_CHARACTERS');
      }
    }
  });

  it('rejects default and configurable prohibited terms', () => {
    const defaultBlocked = validateDisplayName('Metro Admin');
    expect(defaultBlocked.valid).toBe(false);
    if (!defaultBlocked.valid) {
      expect(defaultBlocked.code).toBe('DISPLAY_NAME_PROHIBITED_TERM');
    }

    const customTerms = parseProhibitedTerms('vipuser, conductor');
    const customBlocked = validateDisplayName('VIP User', { prohibitedTerms: customTerms });
    expect(customBlocked.valid).toBe(false);
    if (!customBlocked.valid) {
      expect(customBlocked.code).toBe('DISPLAY_NAME_PROHIBITED_TERM');
    }
  });

  it('handles Unicode alphabetic names including Devanagari and accented Latin scripts', () => {
    const devanagari = validateDisplayName('  रोहन देशमुख  ');
    expect(devanagari.valid).toBe(true);
    if (devanagari.valid) {
      expect(devanagari.displayName).toBe('रोहन देशमुख');
      expect(devanagari.normalizedName).toBe('रोहन देशमुख');
    }

    const accented = validateDisplayName('José Álvarez');
    expect(accented.valid).toBe(true);
    if (accented.valid) {
      expect(accented.displayName).toBe('José Álvarez');
      expect(accented.normalizedName).toBe('josé álvarez');
    }
  });
});
