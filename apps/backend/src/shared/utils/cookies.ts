import type { Response } from 'express';
import type { AppEnv } from '../../config/env.js';

export function parseCookieHeader(cookieHeader: string | undefined): Record<string, string> {
  if (!cookieHeader || cookieHeader.trim().length === 0) {
    return {};
  }

  const cookies: Record<string, string> = {};
  const pairs = cookieHeader.split(';');

  for (const pair of pairs) {
    const separatorIndex = pair.indexOf('=');
    if (separatorIndex <= 0) {
      continue;
    }

    const name = pair.slice(0, separatorIndex).trim();
    const rawValue = pair.slice(separatorIndex + 1).trim();

    if (!name) {
      continue;
    }

    try {
      cookies[name] = decodeURIComponent(rawValue);
    } catch {
      cookies[name] = rawValue;
    }
  }

  return cookies;
}

export interface ParsedSessionToken {
  sessionId: string;
  sessionSecret: string;
}

export function formatSessionCookieToken(sessionId: string, sessionSecret: string): string {
  return `${sessionId}.${sessionSecret}`;
}

export function parseSessionCookieToken(token: string | undefined): ParsedSessionToken | null {
  if (!token) {
    return null;
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }

  const [sessionId, sessionSecret] = parts;
  if (!sessionId || !sessionSecret) {
    return null;
  }

  if (sessionId.length < 16 || sessionSecret.length < 32) {
    return null;
  }

  return { sessionId, sessionSecret };
}

export function setSessionCookie(res: Response, env: AppEnv, token: string): void {
  res.cookie(env.SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: env.SESSION_COOKIE_SECURE,
    sameSite: env.SESSION_COOKIE_SAME_SITE,
    maxAge: env.SESSION_MAX_AGE,
    path: '/',
  });
}

export function clearSessionCookie(res: Response, env: AppEnv): void {
  res.clearCookie(env.SESSION_COOKIE_NAME, {
    httpOnly: true,
    secure: env.SESSION_COOKIE_SECURE,
    sameSite: env.SESSION_COOKIE_SAME_SITE,
    path: '/',
  });
}
