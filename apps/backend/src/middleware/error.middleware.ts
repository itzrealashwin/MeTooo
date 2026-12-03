import type { ErrorRequestHandler } from 'express';
import type { Logger } from 'pino';
import { ZodError } from 'zod';
import { AppError } from '../shared/errors/app-error.js';
import { getRequestId, sendError } from '../shared/types/api-response.js';

interface HttpSyntaxError extends SyntaxError {
  status?: number;
  type?: string;
}

function isMalformedJsonError(err: unknown): err is HttpSyntaxError {
  return (
    err instanceof SyntaxError &&
    'status' in err &&
    (err as HttpSyntaxError).status === 400 &&
    'body' in err
  );
}

function isCorsError(err: unknown): err is Error {
  return err instanceof Error && err.message.includes('not allowed by CORS');
}

export function createErrorMiddleware(options: {
  logger: Logger;
  isProduction: boolean;
}): ErrorRequestHandler {
  const { logger, isProduction } = options;

  return (err, req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }

    const requestId = getRequestId(req, res);

    if (err instanceof ZodError) {
      const details = err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      }));

      logger.warn({ requestId, issues: details }, 'Request validation failed');

      sendError(req, res, {
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: isProduction ? undefined : details,
      });
      return;
    }

    if (isMalformedJsonError(err)) {
      logger.warn({ requestId }, 'Malformed JSON request body');

      sendError(req, res, {
        statusCode: 400,
        code: 'INVALID_JSON',
        message: 'Malformed JSON payload',
      });
      return;
    }

    if (isCorsError(err)) {
      logger.warn({ requestId, origin: req.header('origin') }, 'Blocked CORS origin');

      sendError(req, res, {
        statusCode: 403,
        code: 'CORS_FORBIDDEN',
        message: 'Origin is not allowed',
      });
      return;
    }

    if (err instanceof AppError) {
      if (err.statusCode >= 500) {
        logger.error({ err, requestId, code: err.code }, err.message);
      } else {
        logger.warn({ requestId, code: err.code, statusCode: err.statusCode }, err.message);
      }

      sendError(req, res, {
        statusCode: err.statusCode,
        code: err.code,
        message: err.message,
        details: !isProduction || err.exposeDetails ? err.details : undefined,
      });
      return;
    }

    logger.error({ err, requestId }, 'Unhandled error');

    sendError(req, res, {
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: isProduction
        ? 'An unexpected error occurred'
        : err instanceof Error
          ? err.message
          : 'An unexpected error occurred',
    });
  };
}
