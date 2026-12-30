import assert from "node:assert/strict";
import test from "node:test";
import { calculateProgressPercent } from "./progress.js";

test("daily progress handles zero, target, and over-target consumption", () => {
  assert.equal(calculateProgressPercent(0, 2000), 0);
  assert.equal(calculateProgressPercent(2000, 2000), 100);
  assert.equal(calculateProgressPercent(2400, 2000), 100);
});

test("daily progress remains neutral when consumption or target is unavailable", () => {
  assert.equal(calculateProgressPercent(null, 2000), 0);
  assert.equal(calculateProgressPercent(500, null), 0);
  assert.equal(calculateProgressPercent(500, 0), 0);
  assert.equal(calculateProgressPercent(-1, 2000), 0);
  assert.equal(calculateProgressPercent(Number.NaN, 2000), 0);
  assert.equal(calculateProgressPercent(500, Number.POSITIVE_INFINITY), 0);
});

test("daily progress preserves fractional percentages", () => {
  assert.equal(calculateProgressPercent(125, 1000), 12.5);
});
