// The monitors' bytes and states, with FramebufferUpdates recorded from the pipe's own encoder
// (pipe/internal/screen/desktop_layout.go) for monitors placed left of and above the main one.
import assert from "node:assert/strict";
import { test } from "node:test";
import { askDesktopSize, hookDesktopSize } from "./novnc-desktop.js";
import { ALL, monitorViews } from "./views.js";

// Two: the main 1920x1080 at 0,0 and a 1280x1024 at -1280,56. All is 3200x1080.
const twoAll = [0,0,0,1, 0,0,0,0,12,128,4,56,255,255,254,204, 2,0,0,0,
  0,0,0,1,5,0,0,0,7,128,4,56,0,0,0,0, 0,0,0,2,0,0,0,56,5,0,4,0,0,0,0,0];
// Three: the main 2560x1440 at 0,0, a 1920x1080 at -1920,-200, a turned 1080x1920 at 2560,-300.
const threeAll = [0,0,0,1, 0,0,0,0,21,184,7,128,255,255,254,204, 3,0,0,0,
  0,0,0,1,7,128,1,44,10,0,5,160,0,0,0,0, 0,0,0,2,0,0,0,100,7,128,4,56,0,0,0,0,
  0,0,0,3,17,128,0,0,4,56,7,128,0,0,0,0];
// The answer to a request for monitor 3 alone (reason 1, status 0), and a "no" while on it (status 3).
const threeOn3 = [0,0,0,1, 0,1,0,0,4,56,7,128,255,255,254,204, 1,0,0,0, 0,0,0,3,0,0,0,0,4,56,7,128,0,0,0,0];
const refusedOn3 = [0,0,0,1, 0,1,0,3,4,56,7,128,255,255,254,204, 1,0,0,0, 0,0,0,3,0,0,0,0,4,56,7,128,0,0,0,0];

// Big-endian bytes, and a FramebufferUpdate of one -308 rectangle made the way the pipe makes it.
const be = (n, size) => Array.from({ length: size }, (_, i) => (n >>> (8 * (size - 1 - i))) & 255);
const words = (...numbers) => numbers.flatMap((n) => be(n, 2));
function update(reason, status, width, height, screens) {
  return [0, 0, ...words(1, reason, status, width, height), ...be(-308, 4), screens.length, 0, 0, 0,
    ...screens.flatMap((s) => [...be(s.id, 4), ...words(s.x, s.y, s.width, s.height), 0, 0, 0, 0])];
}
const alone = (reason, status, id, width, height) =>
  update(reason, status, width, height, [{ id, x: 0, y: 0, width, height }]);

// A noVNC RFB as far as the hook goes: its queue (core/websock.js), its rectangle and its handler,
// which like noVNC's waits for the whole rectangle and keeps the size unless it is a refusal.
function fakeRfb() {
  let [sent, queue] = [[], []];
  const push = (size) => (n) => sent.push(...be(n, size));
  const sock = {
    rQlen: () => queue.length, rQpeek8: () => queue[0], rQpeekBytes: (n) => Uint8Array.from(queue.slice(0, n)),
    sQpush8: push(1), sQpush16: push(2), sQpush32: push(4), flush: () => sent.push("flush"),
  };
  const rfb = { _sock: sock, _FBU: {}, sizes: [], sent };
  rfb._handleExtendedDesktopSize = function () {
    if (queue.length < 4 || queue.length < 4 + 16 * queue[0]) return false;
    queue = queue.slice(4 + 16 * queue[0]);
    if (this._FBU.x !== 1 || this._FBU.y === 0) this.sizes.push([this._FBU.width, this._FBU.height]);
    return true;
  };
  // Hands noVNC one update in two pieces, as a data channel may: the rectangle's data comes later.
  rfb.receive = (bytes) => {
    const word = (at) => (bytes[at] << 8) | bytes[at + 1];
    Object.assign(rfb._FBU, { x: word(4), y: word(6), width: word(8), height: word(10) });
    queue = bytes.slice(16, 20);
    const first = rfb._handleExtendedDesktopSize();
    queue = bytes.slice(16);
    return [first, rfb._handleExtendedDesktopSize()];
  };
  return rfb;
}

function follow() {
  const rfb = fakeRfb();
  const [views, notices] = [monitorViews(), []];
  hookDesktopSize(rfb, (message) => notices.push(views.take(message)));
  return { rfb, views, notices, ask: (choice) => askDesktopSize(rfb, views.ask(choice)) };
}

test("reads every monitor of All, placed from 0 even with one left of or above the main one", () => {
  const { rfb, views } = follow();
  assert.deepEqual(rfb.receive(threeAll), [false, true]);
  assert.deepEqual(views.monitors(), [
    { id: 1, x: 1920, y: 300, width: 2560, height: 1440 },
    { id: 2, x: 0, y: 100, width: 1920, height: 1080 },
    { id: 3, x: 4480, y: 0, width: 1080, height: 1920 },
  ]);
  assert.deepEqual(views.allSize(), { width: 5560, height: 1920 });
  assert.equal(views.choice(), ALL);
  assert.deepEqual(rfb.sizes, [[5560, 1920]]); // noVNC still resizes on its own
});

test("asks for one monitor with the bytes of noVNC's setDesktopSize, and for All with every monitor", () => {
  const { rfb, views, ask } = follow();
  rfb.receive(twoAll);
  ask(2);
  const one = [251, 0, 5, 0, 4, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0, 0, 5, 0, 4, 0, 0, 0, 0, 0, "flush"];
  assert.deepEqual(rfb.sent.splice(0), one);
  rfb.receive(alone(1, 0, 2, 1280, 1024));
  assert.equal(views.choice(), 2);
  rfb.receive(alone(0, 0, 2, 1280, 1024)); // repeated after a whole-picture request
  assert.equal(views.choice(), 2);
  ask(ALL);
  assert.deepEqual(rfb.sent, [251, 0, 12, 128, 4, 56, 2, 0, ...twoAll.slice(20, 52), "flush"]);
  rfb.receive(update(1, 0, 3200, 1080, views.monitors()));
  assert.equal(views.choice(), ALL);
});

test("a refused request keeps the view and says so", () => {
  assert.deepEqual([threeOn3, refusedOn3], [alone(1, 0, 3, 1080, 1920), alone(1, 3, 3, 1080, 1920)]);
  const { rfb, views, notices, ask } = follow();
  rfb.receive(threeAll);
  ask(3);
  rfb.receive(threeOn3);
  ask(ALL);
  rfb.receive(refusedOn3);
  assert.equal(views.choice(), 3);
  assert.deepEqual(notices, [null, null, "refused"]);
  assert.deepEqual(rfb.sizes, [[5560, 1920], [1080, 1920]]); // noVNC keeps the picture too
});

test("a monitors change goes back to All with the new list, and says so", () => {
  const { rfb, views, notices, ask } = follow();
  rfb.receive(threeAll);
  ask(3);
  rfb.receive(threeOn3);
  rfb.receive(twoAll);
  assert.deepEqual(notices, [null, null, "changed"]);
  assert.equal(views.choice(), ALL);
  assert.deepEqual(views.monitors().map((s) => s.id), [1, 2]);
});

test("a request overtaken by a monitors change is not called refused", () => {
  const { rfb, views, notices, ask } = follow();
  rfb.receive(threeAll);
  ask(3);
  rfb.receive(twoAll.with(5, 1).with(7, 3)); // reason 1, status 3, with the view shown next
  rfb.receive(twoAll);
  assert.deepEqual(notices, [null, null, "changed"]);
  assert.equal(views.monitors().length, 2);
});

test("a view asked for before the latest request is not taken for All", () => {
  const { rfb, views, notices, ask } = follow();
  rfb.receive(threeAll);
  ask(2);
  ask(3);
  rfb.receive(alone(0, 0, 2, 1920, 1080)); // the PC got to the first request first
  assert.equal(views.choice(), 2);
  rfb.receive(alone(1, 3, 3, 1080, 1920)); // the first, overtaken; then the second
  rfb.receive(threeOn3);
  assert.equal(views.choice(), 3);
  assert.equal(views.monitors().length, 3);
  assert.deepEqual(notices, [null, null, null, null]);
});

test("a PC with one monitor never has a choice to make or a note to show", () => {
  const { rfb, views, notices } = follow();
  const sizes = [[1920, 1080], [1920, 1080], [1280, 720]]; // the last after a new resolution
  for (const size of sizes) rfb.receive(alone(0, 0, 1, ...size));
  assert.equal(views.monitors().length, 1);
  assert.equal(views.choice(), ALL);
  assert.deepEqual(notices, [null, null, null]);
  assert.deepEqual(rfb.sizes, sizes);
});
