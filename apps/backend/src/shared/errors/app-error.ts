export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;
  public readonly isOperational: boolean;

  constructor(options: {
    statusCode: number;
    code: string;
    message: string;
    details?: unknown;
    isOperational?: boolean;
  }) {
    super(options.message);
    this.name = 'AppError';
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.details = options.details;
    this.isOperational = options.isOperational ?? true;
    Error.captureStackTrace(this, this.constructor);
  }

  static badRequest(message: string, code = 'BAD_REQUEST', details?: unknown): AppError {
    return new AppError({ statusCode: 400, code, message, details });
  }

  static unauthorized(message = 'Passenger session required', code = 'UNAUTHORIZED'): AppError {
    return new AppError({ statusCode: 401, code, message });
  }

  static forbidden(message = 'Access forbidden', code = 'FORBIDDEN'): AppError {
    return new AppError({ statusCode: 403, code, message });
  }

  static notFound(message = 'Resource not found', code = 'NOT_FOUND'): AppError {
    return new AppError({ statusCode: 404, code, message });
  }

  static conflict(message: string, code = 'CONFLICT', details?: unknown): AppError {
    return new AppError({ statusCode: 409, code, message, details });
  }

  static serviceUnavailable(
    message = 'Service temporarily unavailable',
    code = 'SERVICE_UNAVAILABLE',
    details?: unknown,
  ): AppError {
    return new AppError({ statusCode: 503, code, message, details });
  }

  static internal(message = 'Internal server error', code = 'INTERNAL_ERROR'): AppError {
    return new AppError({
      statusCode: 500,
      code,
      message,
      isOperational: false,
    });
  }
}
