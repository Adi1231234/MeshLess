// CI runs it: node --test "site/**/*.test.js".
import assert from "node:assert/strict";
import { test } from "node:test";
import { namesOf, readCopy } from "./copy.js";

const devices = [{ id: "pc-1", name: "Till 1" }, { id: "pc-2", name: "Till 2" }];
const taken_at = "2026-01-02T03:04:05Z";

test("a copy is read with the time it was taken", () => {
  assert.deepEqual(readCopy(JSON.stringify({ taken_at, devices })), { takenAt: Date.UTC(2026, 0, 2, 3, 4, 5), devices });
});

test("a file that is not a copy, or holds no devices, is none", () => {
  const others = [null, 5, [], {}, { devices }, { taken_at: "then", devices },
    { taken_at }, { taken_at, devices: [] }, { taken_at, devices: [null] }];
  for (const other of others) assert.equal(readCopy(JSON.stringify(other)), null, JSON.stringify(other));
  assert.equal(readCopy("not json"), null);
});

test("the names of all devices, or of some by id", () => {
  assert.equal(namesOf(devices), "Till 1, Till 2");
  assert.equal(namesOf(devices, ["pc-2"]), "Till 2");
});
