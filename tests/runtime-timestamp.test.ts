import assert from "node:assert/strict";
import test from "node:test";

import { isRfc3339Timestamp } from "../lib/runtime/timestamp";

test("wire timestamps accept browser and PostgreSQL timestamptz formats", () => {
  for (const value of [
    "2026-07-25T20:00:00Z",
    "2026-07-25T20:00:00.000Z",
    "2026-07-25T20:00:00+00:00",
    "2026-07-25T20:00:00.123456+00:00",
    "2026-07-25T13:00:00-07:00",
    "2024-02-29T23:59:59+14:00",
  ]) {
    assert.equal(isRfc3339Timestamp(value), true, value);
  }
});

test("wire timestamps reject normalized, ambiguous, and invalid dates", () => {
  for (const value of [
    "2026-07-25",
    "July 25, 2026",
    "2026-07-25T20:00:00",
    "2026-02-29T20:00:00Z",
    "2026-04-31T20:00:00Z",
    "2026-13-01T20:00:00Z",
    "2026-07-25T24:00:00Z",
    "2026-07-25T20:60:00Z",
    "2026-07-25T20:00:60Z",
    "2026-07-25T20:00:00+14:01",
    "2026-07-25T20:00:00+15:00",
    "2026-07-25T20:00:00.1234567Z",
  ]) {
    assert.equal(isRfc3339Timestamp(value), false, value);
  }
});
