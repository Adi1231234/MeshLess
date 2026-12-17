// The monitors' bytes and requests, with FramebufferUpdates recorded from the pipe's own encoder.
import assert from "node:assert/strict";
import { test } from "node:test";
import { alone, follow, refusedOn3, threeAll, threeOn3, twoAll, update } from "./fake-rfb.test.js";
import { ALL } from "./views.js";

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
