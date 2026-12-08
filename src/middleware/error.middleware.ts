import { Request, Response, NextFunction } from "express";
import { Prisma } from "@prisma/client";
import crypto from "crypto";
import { AppError, sendError } from "../utils/response";

export interface SafeErrorPayload {
  statusCode: number;
  code: string;
  message: string;
  details?: Record<string, string>;
}

function generateDiagnosticId(): string {
  return `HMS-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
}

const PRISMA_KNOWN_ERROR_MAP: Record<string, SafeErrorPayload> = {
  P1001: {
    statusCode: 503,
    code: "ERR_503_SERVICE_UNAVAILABLE",
    message: "Service unavailable. Please try again later.",
  },
  P2000: {
    statusCode: 400,
    code: "ERR_400_INVALID_INPUT",
    message: "One or more entered values exceed the allowed length.",
  },
  P2001: {
    statusCode: 404,
    code: "ERR_404_NOT_FOUND",
    message: "The requested information could not be found.",
  },
  P2002: {
    statusCode: 409,
    code: "ERR_409_CONFLICT",
    message: "This information already exists.",
  },
  P2003: {
    statusCode: 409,
    code: "ERR_DB_CONSTRAINT",
    message: "This operation conflicts with existing records.",
  },
  P2011: {
    statusCode: 422,
    code: "ERR_422_VALIDATION",
    message: "Please fill in all required information.",
  },
  P2014: {
    statusCode: 409,
    code: "ERR_DB_CONSTRAINT",
    message: "This operation conflicts with existing records.",
  },
  P2025: {
    statusCode: 404,
    code: "ERR_404_NOT_FOUND",
    message: "The requested information could not be found.",
  },
};

/**
 * Maps any thrown error (AppError, Prisma, JWT, SyntaxError, Multer, or unknown)
 * into a safe, user-friendly payload with a standardized application error code.
 */
export function mapErrorToSafePayload(err: unknown): SafeErrorPayload {
  if (err instanceof AppError) {
    return {
      statusCode: err.statusCode,
      code: err.code,
      message: err.message,
      ...(err.details ? { details: err.details } : {}),
    };
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    const mapped = PRISMA_KNOWN_ERROR_MAP[err.code];
    if (mapped) {
      return mapped;
    }
    return {
      statusCode: 500,
      code: "ERR_500_INTERNAL_SERVER",
      message: "An unexpected error occurred. Please try again.",
    };
  }

  if (err instanceof Prisma.PrismaClientValidationError) {
    return {
      statusCode: 500,
      code: "ERR_500_INTERNAL_SERVER",
      message: "An unexpected error occurred. Please try again.",
    };
  }

  if (err instanceof Prisma.PrismaClientInitializationError) {
    return {
      statusCode: 503,
      code: "ERR_503_SERVICE_UNAVAILABLE",
      message: "Service unavailable. Please try again later.",
    };
  }

  if (err instanceof Prisma.PrismaClientRustPanicError) {
    return {
      statusCode: 500,
      code: "ERR_500_INTERNAL_SERVER",
      message: "An unexpected error occurred. Please try again.",
    };
  }

  const anyErr = err as {
    name?: string;
    status?: number;
    statusCode?: number;
    code?: string;
    message?: string;
  };

  if (
    anyErr?.name === "JsonWebTokenError" ||
    anyErr?.name === "TokenExpiredError"
  ) {
    return {
      statusCode: 401,
      code: "ERR_401_UNAUTHORIZED",
      message: "Please log in again to continue.",
    };
  }

  if (err instanceof SyntaxError && anyErr?.status === 400) {
    return {
      statusCode: 400,
      code: "ERR_400_BAD_REQUEST",
      message: "Please check the entered details and try again.",
    };
  }

  if (anyErr?.code === "LIMIT_FILE_SIZE") {
    return {
      statusCode: 413,
      code: "ERR_413_FILE_TOO_LARGE",
      message: "Please upload a smaller file and try again.",
    };
  }

  if (
    typeof anyErr?.message === "string" &&
    /Not allowed by CORS/i.test(anyErr.message)
  ) {
    return {
      statusCode: 403,
      code: "ERR_403_FORBIDDEN",
      message: "You don't have permission to perform this action.",
    };
  }

  return {
    statusCode: 500,
    code: "ERR_500_INTERNAL_SERVER",
    message: "An unexpected error occurred. Please try again.",
  };
}

/**
 * Global Express error-handling middleware. Logs full technical diagnostics
 * server-side and returns a sanitized JSON response to the client.
 */
export function errorMiddleware(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
) {
  const diagnosticId = generateDiagnosticId();
  const payload = mapErrorToSafePayload(err);

  console.error(
    `[${diagnosticId}] ${req.method} ${req.originalUrl} -> ${payload.statusCode} ${payload.code}`,
    err,
  );

  return sendError(res, payload);
}

const RAW_TECH_MESSAGE_RE =
  /Invalid\s+`?prisma\.|PrismaClient|SQLSTATE|ECONNREFUSED|ETIMEDOUT|ENOTFOUND/i;

const STATUS_TO_DEFAULT_CODE: Record<number, string> = {
  400: "ERR_400_BAD_REQUEST",
  401: "ERR_401_UNAUTHORIZED",
  403: "ERR_403_FORBIDDEN",
  404: "ERR_404_NOT_FOUND",
  409: "ERR_409_CONFLICT",
  422: "ERR_422_VALIDATION",
  500: "ERR_500_INTERNAL_SERVER",
  503: "ERR_503_SERVICE_UNAVAILABLE",
};

/**
 * Controller-level error helper for catch blocks: maps Prisma/technical errors
 * via `mapErrorToSafePayload` and wraps safe operational messages in the standard envelope.
 */
export function handleControllerError(
  res: Response,
  err: unknown,
  defaultStatus = 400,
) {
  const isKnownInfraError =
    err instanceof AppError ||
    err instanceof Prisma.PrismaClientKnownRequestError ||
    err instanceof Prisma.PrismaClientValidationError ||
    err instanceof Prisma.PrismaClientInitializationError ||
    err instanceof Prisma.PrismaClientRustPanicError;

  if (isKnownInfraError) {
    const payload = mapErrorToSafePayload(err);
    if (payload.statusCode >= 500) {
      console.error(`[${generateDiagnosticId()}] Controller error:`, err);
    }
    return sendError(res, payload);
  }

  const anyErr = err as { status?: number; statusCode?: number; message?: string } | undefined;
  const rawMessage = typeof anyErr?.message === "string" ? anyErr.message.trim() : "";

  if (!rawMessage || RAW_TECH_MESSAGE_RE.test(rawMessage)) {
    const payload = mapErrorToSafePayload(err);
    console.error(`[${generateDiagnosticId()}] Sanitized controller error:`, err);
    return sendError(res, payload);
  }

  let statusCode = anyErr?.statusCode ?? anyErr?.status ?? defaultStatus;
  if (statusCode === 400 && /not found/i.test(rawMessage)) {
    statusCode = 404;
  }
  const code = STATUS_TO_DEFAULT_CODE[statusCode] ?? `ERR_${statusCode}_BAD_REQUEST`;

  return sendError(res, {
    statusCode,
    code,
    message: rawMessage,
  });
}
