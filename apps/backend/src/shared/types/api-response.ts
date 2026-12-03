import type { Request, Response } from 'express';

export interface ApiSuccessMeta {
  requestId: string;
  timestamp: string;
}

export interface ApiErrorMeta {
  requestId: string;
  timestamp?: string;
}

export interface ApiSuccessResponse<T> {
  success: true;
  code?: string;
  message: string;
  data: T;
  meta: ApiSuccessMeta;
}

export interface ApiErrorResponse {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  meta: ApiErrorMeta;
}

export function getRequestId(req: Request, res: Response): string {
  const fromLocals = typeof res.locals.requestId === 'string' ? res.locals.requestId : undefined;
  const fromReq = typeof req.requestId === 'string' ? req.requestId : undefined;
  return fromLocals ?? fromReq ?? 'unknown';
}

export function sendSuccess<T>(
  req: Request,
  res: Response,
  options: {
    statusCode?: number;
    code?: string;
    message?: string;
    data: T;
  },
): Response<ApiSuccessResponse<T>> {
  const statusCode = options.statusCode ?? 200;

  return res.status(statusCode).json({
    success: true,
    ...(options.code ? { code: options.code } : {}),
    message: options.message ?? 'Request completed successfully',
    data: options.data,
    meta: {
      requestId: getRequestId(req, res),
      timestamp: new Date().toISOString(),
    },
  });
}

export function sendError(
  req: Request,
  res: Response,
  options: {
    statusCode: number;
    code: string;
    message: string;
    details?: unknown;
  },
): Response<ApiErrorResponse> {
  const payload: ApiErrorResponse = {
    success: false,
    error: {
      code: options.code,
      message: options.message,
      ...(options.details !== undefined ? { details: options.details } : {}),
    },
    meta: {
      requestId: getRequestId(req, res),
    },
  };

  return res.status(options.statusCode).json(payload);
}
