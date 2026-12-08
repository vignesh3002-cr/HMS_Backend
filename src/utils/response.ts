import { Response } from "express";

/**
 * Operational application error carrying an HTTP status code,
 * standardized application error code, and optional safe field details.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: Record<string, string>;
  public readonly isOperational: boolean;

  constructor(
    message: string,
    statusCode = 400,
    code = `ERR_${statusCode}_BAD_REQUEST`,
    details?: Record<string, string>,
    isOperational = true,
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = isOperational;
    Object.setPrototypeOf(this, AppError.prototype);
  }
}

export interface SuccessResponseOptions {
  statusCode?: number;
  code?: string;
  message?: string;
}

/**
 * Sends a standardized JSON success envelope.
 */
export function sendSuccess<T>(
  res: Response,
  data: T,
  options: SuccessResponseOptions = {},
) {
  const {
    statusCode = 200,
    code = `SUC_${statusCode}_OK`,
    message = "",
  } = options;

  return res.status(statusCode).json({
    success: true,
    statusCode,
    code,
    message,
    data,
  });
}

export interface ErrorResponseOptions {
  statusCode?: number;
  code?: string;
  message: string;
  details?: Record<string, string>;
}

/**
 * Sends a standardized JSON error envelope without exposing technical internals.
 */
export function sendError(res: Response, options: ErrorResponseOptions) {
  const {
    statusCode = 500,
    code = "ERR_500_INTERNAL_SERVER",
    message,
    details,
  } = options;

  return res.status(statusCode).json({
    success: false,
    statusCode,
    code,
    message,
    ...(details ? { details } : {}),
  });
}
