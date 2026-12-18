// CI runs it: node --test "site/**/*.test.js".
import assert from "node:assert/strict";
import { test } from "node:test";
import { joinRows, stateOf, warningOf } from "./rows.js";

const request = {
  id: "r1", computer: "pc-1", user: "SHOP\\person", windows: "Windows 11 Pro 24H2", version: "0.9.0",
  ip: "203.0.113.7", requestedAt: "2026-01-01T10:00:00.000Z", expiresAt: "2026-01-02T10:00:00.000Z",
  online: true, shared: [],
};
const labels = (rows) => rows.map(([label]) => label.key);

test("a request shows who is signed in, Windows, its version, IP and its two times", () => {
  const rows = joinRows(request);
  assert.deepEqual(labels(rows), ["join.user", "join.windows", "join.version", "join.ip", "join.asked", "join.ends"]);
  assert.equal(rows[0][1], "SHOP\\person");
  assert.deepEqual(rows[4][1], { key: "join.at", values: { at: Date.parse(request.requestedAt) } });
});

test("no one signed in and no version are said; an empty Windows or IP is left out", () => {
  const rows = joinRows({ ...request, user: "", version: "", windows: "", ip: "" });
  assert.deepEqual(labels(rows), ["join.user", "join.version", "join.asked", "join.ends"]);
  assert.deepEqual(rows[0][1], { key: "join.nobody", values: {} });
  assert.deepEqual(rows[1][1], { key: "join.unknown", values: {} });
});

test("a shared name, IP or both each have their own warning, and nothing shared has none", () => {
  assert.equal(warningOf([]), null);
  assert.equal(warningOf(undefined), null);
  assert.equal(warningOf(["computer"]), "join.shared.computer");
  assert.equal(warningOf(["ip"]), "join.shared.ip");
  assert.equal(warningOf(["computer", "ip"]), "join.shared.both");
});

test("the state line says whether the PC is waiting on its socket now", () => {
  assert.equal(stateOf(request), "join.waiting");
  assert.equal(stateOf({ ...request, online: false }), "join.away");
});
