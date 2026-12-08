"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppError = void 0;
exports.sendSuccess = sendSuccess;
exports.sendError = sendError;
/**
 * Operational application error carrying an HTTP status code,
 * standardized application error code, and optional safe field details.
 */
class AppError extends Error {
    statusCode;
    code;
    details;
    isOperational;
    constructor(message, statusCode = 400, code = `ERR_${statusCode}_BAD_REQUEST`, details, isOperational = true) {
        super(message);
        this.statusCode = statusCode;
        this.code = code;
        this.details = details;
        this.isOperational = isOperational;
        Object.setPrototypeOf(this, AppError.prototype);
    }
}
exports.AppError = AppError;
/**
 * Sends a standardized JSON success envelope.
 */
function sendSuccess(res, data, options = {}) {
    const { statusCode = 200, code = `SUC_${statusCode}_OK`, message = "", } = options;
    return res.status(statusCode).json({
        success: true,
        statusCode,
        code,
        message,
        data,
    });
}
/**
 * Sends a standardized JSON error envelope without exposing technical internals.
 */
function sendError(res, options) {
    const { statusCode = 500, code = "ERR_500_INTERNAL_SERVER", message, details, } = options;
    return res.status(statusCode).json({
        success: false,
        statusCode,
        code,
        message,
        ...(details ? { details } : {}),
    });
}
