import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';

const SESSION_SECRET_BYTE_LENGTH = 32;

export function generateSessionId(): string {
  return randomUUID();
}

export function generateSessionSecret(): string {
  return randomBytes(SESSION_SECRET_BYTE_LENGTH).toString('base64url');
}

export function hashSessionSecret(sessionSecret: string, hashSecret: string): string {
  return createHmac('sha256', hashSecret).update(sessionSecret, 'utf8').digest('hex');
}

export function verifySessionSecret(
  sessionSecret: string,
  storedHash: string,
  hashSecret: string,
): boolean {
  const computedHex = hashSessionSecret(sessionSecret, hashSecret);

  if (computedHex.length !== storedHash.length) {
    return false;
  }

  const computedBuf = Buffer.from(computedHex, 'hex');
  const storedBuf = Buffer.from(storedHash, 'hex');

  if (computedBuf.length === 0 || computedBuf.length !== storedBuf.length) {
    return false;
  }

  return timingSafeEqual(computedBuf, storedBuf);
}

export function computeSessionRequestFingerprint(payload: {
  displayName: string;
  normalizedDisplayName: string;
}): string {
  return createHash('sha256').update(JSON.stringify(payload), 'utf8').digest('hex');
}
