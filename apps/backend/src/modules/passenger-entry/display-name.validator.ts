export const DISPLAY_NAME_RULES = {
  minLength: 3,
  maxLength: 24,
} as const;

export const DEFAULT_PROHIBITED_TERMS: readonly string[] = [
  'admin',
  'administrator',
  'moderator',
  'support',
  'system',
  'metooo',
  'punemetro',
  'staff',
  'official',
  'bot',
];

export type DisplayNameErrorCode =
  | 'DISPLAY_NAME_EMPTY'
  | 'DISPLAY_NAME_TOO_SHORT'
  | 'DISPLAY_NAME_TOO_LONG'
  | 'DISPLAY_NAME_UNSUPPORTED_CHARACTERS'
  | 'DISPLAY_NAME_PROHIBITED_TERM';

export interface ValidatedDisplayName {
  valid: true;
  displayName: string;
  normalizedName: string;
}

export interface InvalidDisplayName {
  valid: false;
  code: DisplayNameErrorCode;
  message: string;
}

export type DisplayNameValidationResult = ValidatedDisplayName | InvalidDisplayName;

export interface DisplayNameValidationOptions {
  prohibitedTerms?: readonly string[];
}

// Permits Unicode letters (\p{L}), combining marks (\p{M}) for Indic/accented scripts, and ASCII spaces.
const ALLOWED_DISPLAY_NAME_REGEX = /^[\p{L}\p{M} ]+$/u;
const STARTS_WITH_LETTER_REGEX = /^\p{L}/u;

export function parseProhibitedTerms(rawTerms: string): string[] {
  return rawTerms
    .split(',')
    .map((term) => term.trim())
    .filter(Boolean);
}

/**
 * Produces a canonical normalized representation for duplicate nickname detection
 * and prohibited-term checks without mutating the user's preferred casing.
 */
export function normalizeDisplayName(rawName: string): string {
  return rawName.normalize('NFKC').trim().replace(/ {2,}/g, ' ').toLocaleLowerCase('en-US');
}

function collapseDisplaySpaces(rawName: string): string {
  return rawName.normalize('NFC').trim().replace(/ {2,}/g, ' ');
}

function containsProhibitedTerm(
  normalizedName: string,
  prohibitedTerms: readonly string[],
): boolean {
  if (prohibitedTerms.length === 0) {
    return false;
  }

  const tokens = normalizedName.split(' ').filter(Boolean);
  const compactName = tokens.join('');

  for (const rawTerm of prohibitedTerms) {
    const normalizedTerm = normalizeDisplayName(rawTerm);
    if (!normalizedTerm) {
      continue;
    }

    const compactTerm = normalizedTerm.replace(/ /g, '');
    if (
      normalizedName === normalizedTerm ||
      tokens.includes(normalizedTerm) ||
      compactName.includes(compactTerm)
    ) {
      return true;
    }
  }

  return false;
}

export function validateDisplayName(
  rawName: string,
  options?: DisplayNameValidationOptions,
): DisplayNameValidationResult {
  const nfcRaw = rawName.normalize('NFC');
  const trimmed = nfcRaw.trim();

  if (trimmed.length === 0) {
    return {
      valid: false,
      code: 'DISPLAY_NAME_EMPTY',
      message: 'Please enter a display name to continue.',
    };
  }

  // Reject tabs, newlines, or non-ASCII space separators before collapsing standard spaces.
  if (/[\t\r\n\v\f\u00A0]/u.test(trimmed)) {
    return {
      valid: false,
      code: 'DISPLAY_NAME_UNSUPPORTED_CHARACTERS',
      message: 'Display name can only include letters and single spaces.',
    };
  }

  const displayName = collapseDisplaySpaces(trimmed);

  if (
    !ALLOWED_DISPLAY_NAME_REGEX.test(displayName) ||
    !STARTS_WITH_LETTER_REGEX.test(displayName)
  ) {
    return {
      valid: false,
      code: 'DISPLAY_NAME_UNSUPPORTED_CHARACTERS',
      message: 'Display name can only include letters and spaces.',
    };
  }

  const charCount = [...displayName].length;

  if (charCount < DISPLAY_NAME_RULES.minLength) {
    return {
      valid: false,
      code: 'DISPLAY_NAME_TOO_SHORT',
      message: `Display name must be at least ${DISPLAY_NAME_RULES.minLength} characters.`,
    };
  }

  if (charCount > DISPLAY_NAME_RULES.maxLength) {
    return {
      valid: false,
      code: 'DISPLAY_NAME_TOO_LONG',
      message: `Display name must be ${DISPLAY_NAME_RULES.maxLength} characters or fewer.`,
    };
  }

  const normalizedName = normalizeDisplayName(displayName);
  const prohibitedTerms = options?.prohibitedTerms ?? DEFAULT_PROHIBITED_TERMS;

  if (containsProhibitedTerm(normalizedName, prohibitedTerms)) {
    return {
      valid: false,
      code: 'DISPLAY_NAME_PROHIBITED_TERM',
      message: 'That display name includes a reserved or prohibited term. Please choose another.',
    };
  }

  return {
    valid: true,
    displayName,
    normalizedName,
  };
}
