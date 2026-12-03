import { timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { AppEnv } from '../config/env.js';
import { AppError } from '../shared/errors/app-error.js';

export interface AdminAuthMiddlewareOptions {
  env: AppEnv;
}

function timingSafeTokenEquals(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length === 0 || a.length !== b.length) {
    return false;
  }
  return timingSafeEqual(a, b);
}

/**
 * Fail-closed administrative authorization boundary for Submodule 1E.
 *
 * - Never grants access based on anonymous passenger session cookies.
 * - Fails closed (`503 ADMIN_AUTH_NOT_CONFIGURED`) if no admin auth token
 *   or upstream admin auth middleware is configured.
 * - Ready to be replaced by a full SSO/RBAC admin auth middleware when built.
 */
export function createAdminAuthMiddleware(options: AdminAuthMiddlewareOptions): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const configuredToken = options.env.ADMIN_API_TOKEN;
    if (!configuredToken || configuredToken.length === 0) {
      next(
        AppError.serviceUnavailable(
          'Administrative authentication is not configured.',
          'ADMIN_AUTH_NOT_CONFIGURED',
        ),
      );
      return;
    }

    const authHeader = req.header('authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      next(
        AppError.unauthorized(
          'Administrative bearer authentication is required.',
          'ADMIN_AUTHENTICATION_REQUIRED',
        ),
      );
      return;
    }

    const providedToken = authHeader.slice('Bearer '.length).trim();
    if (!timingSafeTokenEquals(providedToken, configuredToken)) {
      next(AppError.forbidden('Administrative authorization rejected.', 'ADMIN_FORBIDDEN'));
      return;
    }

    const actorHeader = req.header('x-admin-actor')?.trim();
    req.adminActor = {
      adminId: actorHeader && actorHeader.length > 0 ? actorHeader : 'admin-operator',
    };

    next();
  };
}
