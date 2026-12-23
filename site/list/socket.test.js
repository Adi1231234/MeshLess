import assert from "node:assert/strict";
import { afterEach, beforeEach, mock, test } from "node:test";
import { FIRST_WAIT_MS, LONGEST_WAIT_MS, keepSocket } from "./socket.js";

// The browser's socket as the page sees it: close() only starts the closing, and drops() is its
// close event, which for a socket whose network went away can come much later.
class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSING = 2;
  static CLOSED = 3;
  static made = [];
  readyState = FakeSocket.CONNECTING;
  constructor() { FakeSocket.made.push(this); }
  get inUse() { return this.readyState < FakeSocket.CLOSING; }
  opens() { this.readyState = FakeSocket.OPEN; this.onopen(); }
  close() { if (this.inUse) this.readyState = FakeSocket.CLOSING; }
  drops() { this.readyState = FakeSocket.CLOSED; this.onclose?.(); }
}

const sockets = FakeSocket.made;
const inUse = () => sockets.filter((socket) => socket.inUse);
const online = () => window.dispatchEvent(new Event("online"));
const shown = () => document.dispatchEvent(new Event("visibilitychange"));
const heard = [];
let stop;

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout"] });
  sockets.length = heard.length = 0;
  globalThis.WebSocket = FakeSocket;
  globalThis.window = new EventTarget();
  globalThis.document = Object.assign(new EventTarget(), { visibilityState: "visible" });
  stop = keepSocket("ws://hub/", { opened: () => heard.push("open"), received: (data) => heard.push(data) });
});
afterEach(() => { stop(); mock.timers.reset(); });

// Every try fails until the wait has grown to its longest, which then begins.
function failUntilLongest() {
  for (let wait = FIRST_WAIT_MS; wait < LONGEST_WAIT_MS; wait *= 2) {
    sockets.at(-1).drops();
    mock.timers.tick(wait);
  }
  sockets.at(-1).drops();
}

test("a socket that drops comes back after a wait that doubles up to the longest", () => {
  failUntilLongest();
  const tries = sockets.length;
  mock.timers.tick(LONGEST_WAIT_MS - 1);
  assert.equal(sockets.length, tries);
  mock.timers.tick(1);
  assert.equal(sockets.length, tries + 1);
});

test("back online: it connects at once, and the wait it cut short never makes a second socket", () => {
  failUntilLongest();
  const tries = sockets.length;
  online();
  assert.equal(sockets.length, tries + 1);
  sockets.at(-1).opens();
  mock.timers.tick(LONGEST_WAIT_MS * 2);
  assert.equal(sockets.length, tries + 1);
  assert.equal(inUse().length, 1);
});

test("back online but the first try is too early: the next comes after the first wait", () => {
  failUntilLongest();
  online();
  const tries = sockets.length;
  sockets.at(-1).drops();
  mock.timers.tick(FIRST_WAIT_MS);
  assert.equal(sockets.length, tries + 1);
});

for (const [state, begin] of [["open", (socket) => socket.opens()], ["connecting", () => {}]]) {
  test(`back online with a socket still ${state}: it is replaced, and its late close changes nothing`, () => {
    begin(sockets[0]);
    online();
    assert.equal(sockets.length, 2);
    assert.deepEqual(inUse(), [sockets[1]]);
    sockets[1].opens();
    sockets[0].drops();
    mock.timers.tick(LONGEST_WAIT_MS);
    assert.equal(sockets.length, 2);
  });
}

test("the tab shown again connects only when the socket is closed", () => {
  shown();
  sockets[0].opens();
  shown();
  assert.equal(sockets.length, 1);
  sockets[0].drops();
  shown();
  assert.equal(sockets.length, 2);
});

test("each opening is told, before that socket's messages", () => {
  sockets[0].opens();
  sockets[0].onmessage({ data: "list" });
  online();
  sockets[1].opens();
  assert.deepEqual(heard, ["open", "list", "open"]);
});

test("stopped: the socket is closed, and no event or wait brings one back", () => {
  sockets[0].opens();
  stop();
  assert.equal(inUse().length, 0);
  sockets[0].drops();
  online();
  shown();
  mock.timers.tick(LONGEST_WAIT_MS);
  assert.equal(sockets.length, 1);
});
