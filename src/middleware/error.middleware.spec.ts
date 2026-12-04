import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { AppError } from "../utils/response";
import { mapErrorToSafePayload } from "./error.middleware";

// 1. AppError mappings
const badReq = mapErrorToSafePayload(
  new AppError("Please check the entered details.", 400, "ERR_400_BAD_REQUEST"),
);
assert.equal(badReq.statusCode, 400);
assert.equal(badReq.code, "ERR_400_BAD_REQUEST");

const forbidden = mapErrorToSafePayload(
  new AppError("Access denied", 403, "ERR_403_FORBIDDEN"),
);
assert.equal(forbidden.statusCode, 403);
assert.equal(forbidden.code, "ERR_403_FORBIDDEN");

// 2. PrismaClientKnownRequestError mappings
const makeKnown = (code: string) =>
  new Prisma.PrismaClientKnownRequestError(`Raw prisma ${code}`, {
    code,
    clientVersion: "7.10.0",
  });

assert.equal(mapErrorToSafePayload(makeKnown("P2002")).statusCode, 409);
assert.equal(mapErrorToSafePayload(makeKnown("P2002")).code, "ERR_409_CONFLICT");

assert.equal(mapErrorToSafePayload(makeKnown("P2003")).code, "ERR_DB_CONSTRAINT");
assert.equal(mapErrorToSafePayload(makeKnown("P2025")).statusCode, 404);
assert.equal(mapErrorToSafePayload(makeKnown("P2025")).code, "ERR_404_NOT_FOUND");
assert.equal(mapErrorToSafePayload(makeKnown("P2000")).code, "ERR_400_INVALID_INPUT");
assert.equal(mapErrorToSafePayload(makeKnown("P2011")).statusCode, 422);
assert.equal(mapErrorToSafePayload(makeKnown("P2011")).code, "ERR_422_VALIDATION");
assert.equal(mapErrorToSafePayload(makeKnown("P1001")).statusCode, 503);
assert.equal(
  mapErrorToSafePayload(makeKnown("P1001")).code,
  "ERR_503_SERVICE_UNAVAILABLE",
);

// 3. PrismaClientValidationError & unexpected Error never leak raw text
const valErr = mapErrorToSafePayload(
  new Prisma.PrismaClientValidationError("Invalid `prisma.patient.create()`", {
    clientVersion: "7.10.0",
  }),
);
assert.equal(valErr.statusCode, 500);
assert.equal(valErr.code, "ERR_500_INTERNAL_SERVER");
assert.ok(!/prisma/i.test(valErr.message));

const unexpected = mapErrorToSafePayload(new Error("ECONNREFUSED 127.0.0.1:5432"));
assert.equal(unexpected.statusCode, 500);
assert.equal(unexpected.code, "ERR_500_INTERNAL_SERVER");
assert.ok(!unexpected.message.includes("5432"));

console.log("All backend error.middleware tests passed.");
