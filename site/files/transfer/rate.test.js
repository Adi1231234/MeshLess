import assert from "node:assert/strict";
import { test } from "node:test";
import { meter } from "./rate.js";

test("the speed is the bytes over the last few seconds", () => {
  const sample = meter();
  assert.equal(sample(0, 0).speed, null);
  assert.equal(sample(400, 400).speed, null);
  const now = sample(1000, 1000);
  assert.equal(now.speed, 1000);
  assert.equal(now.left(5000), 4);
});

test("it follows a change of speed, and shows a stall", () => {
  const sample = meter();
  for (let second = 0; second <= 10; second++) sample(second * 1000, second * 1000);
  assert.equal(sample(11000, 1000 * 10 + 4000).speed, (14000 - 8000) / 3);
  const stalled = meter();
  stalled(0, 0);
  stalled(5000, 5000);
  stalled(9000, 5000);
  assert.equal(stalled(9000, 5000).speed, 0);
  assert.equal(stalled(9000, 5000).left(9000), null);
});
