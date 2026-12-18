import assert from "node:assert/strict";
import { test } from "node:test";
import { bytes, duration } from "./format.js";

test("a size is in the largest unit that leaves at least 1", () => {
  assert.equal(bytes(0, "en"), "0 bytes");
  assert.equal(bytes(1, "en"), "1 byte");
  assert.equal(bytes(512, "en"), "512 bytes");
  assert.equal(bytes(16 * 1024 ** 3 - 100 * 1024 ** 2, "en"), "15.9 GB");
  assert.equal(bytes(2.5 * 1024 ** 4, "en"), "2.5 TB");
  assert.equal(bytes(5 * 1024 ** 5, "en"), "5,120 TB");
  assert.equal(bytes(1.5 * 1024 ** 2, "en", { perSecond: true }), "1.5 MB/s");
});

test("a time is in its two largest units", () => {
  assert.equal(duration(3 * 86400 + 4 * 3600 + 59, "en"), "3 days, 4 hours");
  assert.equal(duration(2 * 3600 + 5 * 60, "en"), "2 hours, 5 minutes");
  assert.equal(duration(42 * 60 + 7, "en"), "42 minutes, 7 seconds");
  assert.equal(duration(3 * 86400 + 59, "en"), "3 days");
  assert.equal(duration(125, "en", "short"), "2 min, 5 sec");
});
