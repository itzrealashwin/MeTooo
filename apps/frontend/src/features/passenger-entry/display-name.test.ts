import { describe, expect, it } from 'vitest';
import { normalizeDisplayName, validateDisplayName } from './display-name';

describe('Frontend display-name validation', () => {
  it('validates normal alphabetic and Unicode names', () => {
    expect(validateDisplayName('Meera Kulkarni')).toEqual({
      valid: true,
      displayName: 'Meera Kulkarni',
      normalizedName: 'meera kulkarni',
    });

    expect(validateDisplayName('  प्रथम  ')).toEqual({
      valid: true,
      displayName: 'प्रथम',
      normalizedName: 'प्रथम',
    });
  });

  it('rejects empty, whitespace-only, too-short, and too-long names', () => {
    expect(validateDisplayName('')).toMatchObject({
      valid: false,
      code: 'DISPLAY_NAME_EMPTY',
    });
    expect(validateDisplayName('   ')).toMatchObject({
      valid: false,
      code: 'DISPLAY_NAME_EMPTY',
    });
    expect(validateDisplayName('  Al ')).toMatchObject({
      valid: false,
      code: 'DISPLAY_NAME_TOO_SHORT',
    });
    expect(validateDisplayName('A'.repeat(25))).toMatchObject({
      valid: false,
      code: 'DISPLAY_NAME_TOO_LONG',
    });
  });

  it('rejects unsupported characters and prohibited terms', () => {
    expect(validateDisplayName('Metro#1')).toMatchObject({
      valid: false,
      code: 'DISPLAY_NAME_UNSUPPORTED_CHARACTERS',
    });
    expect(validateDisplayName('Admin User')).toMatchObject({
      valid: false,
      code: 'DISPLAY_NAME_PROHIBITED_TERM',
    });
  });

  it('normalizes whitespace and casing consistently', () => {
    expect(normalizeDisplayName('  Siddharth   Rao  ')).toBe('siddharth rao');
  });
});
