// CI runs it: node --test "site/**/*.test.js".
import assert from "node:assert/strict";
import { test } from "node:test";
import { wholeOf, whatHappened, whoDidIt } from "./what.js";

const entry = (type, extra = {}) => ({ id: 1, at: "2026-01-01T00:00:00.000Z", device: "pc-1", type, ...extra });

test("a connection says the version it runs, when it said one", () => {
  assert.deepEqual(whatHappened(entry("connected", { detail: { version: "1.2.3" } })), [
    "events.what.connectedVersion",
    { version: "1.2.3" },
  ]);
  assert.deepEqual(whatHappened(entry("connected", { detail: {} })), ["events.what.connected"]);
});

test("a disconnection says its code, and its reason when there is one", () => {
  const [key, values] = whatHappened(entry("disconnected", { detail: { code: 1006, reason: "" } }));
  assert.equal(key, "events.what.disconnected");
  assert.equal(values.code, 1006);
  assert.equal(whatHappened(entry("disconnected", { detail: { code: 4000, reason: "replaced" } }))[0], "events.what.disconnectedReason");
});

test("a rename names the old name, and an uninstall says where it was asked", () => {
  assert.deepEqual(whatHappened(entry("renamed", { detail: { from: "old" } })), ["events.what.renamed", { from: "old" }]);
  assert.deepEqual(whatHappened(entry("uninstalled", { detail: { removed: true } })), ["events.what.uninstalledAsked"]);
  assert.deepEqual(whatHappened(entry("uninstalled", { detail: { removed: false } })), ["events.what.uninstalledAtPc"]);
});

test("a person's session says what the site opened, and only a connection when it is not known", () => {
  const opened = (detail) => whatHappened(entry("session", { actor: "person@example.com", detail }));
  assert.deepEqual(opened({ channel: "files" }), ["events.what.sessionFiles"]);
  assert.deepEqual(opened({ channel: "control" }), ["events.what.sessionControl"]);
  for (const detail of [null, { channel: "screen" }, { channel: "shell" }, { channel: "constructor" }]) {
    assert.deepEqual(opened(detail), ["events.what.sessionSite"]);
  }
});

test("a client program's session is a connection for what it was asked to do", () => {
  assert.deepEqual(whatHappened(entry("session", { actor: "mcp" })), ["events.what.sessionClient"]);
  assert.deepEqual(whatHappened(entry("session", { actor: "client" })), ["events.what.sessionClient"]);
});

test("what a PC reported has its own words (reported.test.js), a type this page does not know its name", () => {
  assert.deepEqual(whatHappened(entry("device.shell-opened")), ["events.reported.shellOpened"]);
  assert.deepEqual(whatHappened(entry("something-new")), ["events.what.other", { type: "something-new" }]);
  assert.deepEqual(whatHappened(entry("constructor")), ["events.what.other", { type: "constructor" }]);
});

test("the hub's start says its version, a deploy's long id by its first 8 characters, whole in the tooltip", () => {
  const started = (version) => entry("hub.started", { device: "", actor: "hub", detail: { version } });
  const id = "0f1e2d3c-4b5a-4968-8776-655443322110";
  assert.deepEqual(whatHappened(started(id)), ["events.what.hubStarted", { version: "0f1e2d3c" }]);
  assert.equal(wholeOf(started(id)), id);
  assert.deepEqual(whatHappened(started("v-1")), ["events.what.hubStarted", { version: "v-1" }]);
  assert.equal(wholeOf(started("v-1")), null);
  assert.equal(wholeOf(entry("connected", { detail: { version: "1.2.3-with-a-long-suffix" } })), null);
});

test("a request to join, what became of it, and a key a PC registered each have their own text", () => {
  const request = { request: "r-1", computer: "PC-1", user: "", windows: "", version: "", ip: "203.0.113.5" };
  assert.deepEqual(whatHappened(entry("enroll.requested", { device: "", detail: request })), ["events.what.enrollRequested"]);
  assert.deepEqual(whatHappened(entry("enroll.approved", { detail: request })), ["events.what.enrollApproved"]);
  assert.deepEqual(whatHappened(entry("enroll.rejected", { device: "", detail: request })), ["events.what.enrollRejected"]);
  assert.deepEqual(whatHappened(entry("enroll.expired", { device: "", actor: "hub" })), ["events.what.enrollExpired"]);
  assert.deepEqual(whatHappened(entry("enroll.displaced", { device: "", actor: "hub" })), ["events.what.enrollDisplaced"]);
  assert.deepEqual(whatHappened(entry("key-registered")), ["events.what.keyRegistered"]);
});

test("a PC put back from a copy says so", () => {
  assert.deepEqual(whatHappened(entry("restored", { actor: "person@example.com" })), ["events.what.restored"]);
});

test("who did it: the PC itself, the MCP ('client' from older hubs), the hub, or the person's email", () => {
  assert.deepEqual(whoDidIt(null), ["events.who.pc"]);
  assert.deepEqual(whoDidIt("mcp"), ["events.who.mcp"]);
  assert.deepEqual(whoDidIt("client"), ["events.who.client"]);
  assert.deepEqual(whoDidIt("hub"), ["events.who.hub"]);
  assert.equal(whoDidIt("person@example.com"), null);
});
