// The PC's monitors changing under the viewer: told with reason 0, the view back to All.
import assert from "node:assert/strict";
import { test } from "node:test";
import { alone, follow, threeAll, threeOn3, twoAll } from "./fake-rfb.test.js";
import { ALL } from "./views.js";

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

test("down to the one monitor on show, the same id and size, the list is that one alone", () => {
  const { rfb, views, notices, ask } = follow();
  rfb.receive(threeAll);
  ask(3);
  rfb.receive(threeOn3);
  rfb.receive(alone(0, 0, 3, 1080, 1920)); // monitors 1 and 2 unplugged: All is monitor 3
  assert.deepEqual(notices, [null, null, "changed"]);
  assert.deepEqual(views.monitors(), [{ id: 3, x: 0, y: 0, width: 1080, height: 1920 }]);
  assert.equal(views.choice(), ALL);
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
