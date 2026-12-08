"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const client_1 = require("@prisma/client");
const response_1 = require("../utils/response");
const error_middleware_1 = require("./error.middleware");
// 1. AppError mappings
const badReq = (0, error_middleware_1.mapErrorToSafePayload)(new response_1.AppError("Please check the entered details.", 400, "ERR_400_BAD_REQUEST"));
strict_1.default.equal(badReq.statusCode, 400);
strict_1.default.equal(badReq.code, "ERR_400_BAD_REQUEST");
const forbidden = (0, error_middleware_1.mapErrorToSafePayload)(new response_1.AppError("Access denied", 403, "ERR_403_FORBIDDEN"));
strict_1.default.equal(forbidden.statusCode, 403);
strict_1.default.equal(forbidden.code, "ERR_403_FORBIDDEN");
// 2. PrismaClientKnownRequestError mappings
const makeKnown = (code) => new client_1.Prisma.PrismaClientKnownRequestError(`Raw prisma ${code}`, {
    code,
    clientVersion: "7.10.0",
});
strict_1.default.equal((0, error_middleware_1.mapErrorToSafePayload)(makeKnown("P2002")).statusCode, 409);
strict_1.default.equal((0, error_middleware_1.mapErrorToSafePayload)(makeKnown("P2002")).code, "ERR_409_CONFLICT");
strict_1.default.equal((0, error_middleware_1.mapErrorToSafePayload)(makeKnown("P2003")).code, "ERR_DB_CONSTRAINT");
strict_1.default.equal((0, error_middleware_1.mapErrorToSafePayload)(makeKnown("P2025")).statusCode, 404);
strict_1.default.equal((0, error_middleware_1.mapErrorToSafePayload)(makeKnown("P2025")).code, "ERR_404_NOT_FOUND");
strict_1.default.equal((0, error_middleware_1.mapErrorToSafePayload)(makeKnown("P2000")).code, "ERR_400_INVALID_INPUT");
strict_1.default.equal((0, error_middleware_1.mapErrorToSafePayload)(makeKnown("P2011")).statusCode, 422);
strict_1.default.equal((0, error_middleware_1.mapErrorToSafePayload)(makeKnown("P2011")).code, "ERR_422_VALIDATION");
strict_1.default.equal((0, error_middleware_1.mapErrorToSafePayload)(makeKnown("P1001")).statusCode, 503);
strict_1.default.equal((0, error_middleware_1.mapErrorToSafePayload)(makeKnown("P1001")).code, "ERR_503_SERVICE_UNAVAILABLE");
// 3. PrismaClientValidationError & unexpected Error never leak raw text
const valErr = (0, error_middleware_1.mapErrorToSafePayload)(new client_1.Prisma.PrismaClientValidationError("Invalid `prisma.patient.create()`", {
    clientVersion: "7.10.0",
}));
strict_1.default.equal(valErr.statusCode, 500);
strict_1.default.equal(valErr.code, "ERR_500_INTERNAL_SERVER");
strict_1.default.ok(!/prisma/i.test(valErr.message));
const unexpected = (0, error_middleware_1.mapErrorToSafePayload)(new Error("ECONNREFUSED 127.0.0.1:5432"));
strict_1.default.equal(unexpected.statusCode, 500);
strict_1.default.equal(unexpected.code, "ERR_500_INTERNAL_SERVER");
strict_1.default.ok(!unexpected.message.includes("5432"));
console.log("All backend error.middleware tests passed.");
