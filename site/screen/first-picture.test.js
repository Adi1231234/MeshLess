import assert from "node:assert/strict";
import { test } from "node:test";
import { onFirstPicture } from "./first-picture.js";

// Just enough of noVNC's RFB: an update of rectangles, each a picture or not, read in steps.
class FakeRfb {
  constructor() {
    this.rects = [];
    this.flushed = [];
    this._display = { flush: () => new Promise((resolve) => this.flushed.push(resolve)) };
  }
  _handleDataRect() {
    return this.rects.shift().ready;
  }
  _framebufferUpdate() {
    while (this.rects.length) {
      const rect = this.rects[0];
      if (!rect.picture) this.rects.shift(); // a pointer, a size, a name
      else if (!this._handleDataRect()) return false; // its bytes are not all here yet
    }
    return true;
  }
}

const settle = () => new Promise((resolve) => setImmediate(resolve));

test("an update of only a pointer and a size is no picture", async () => {
  const rfb = new FakeRfb();
  let shown = 0;
  onFirstPicture(rfb, () => shown++);
  rfb.rects = [{ picture: false }, { picture: false }];
  assert.equal(rfb._framebufferUpdate(), true);
  await settle();
  assert.deepEqual([shown, rfb.flushed.length], [0, 0]);
});

test("the picture counts once its update is read and drawn, and only the first time", async () => {
  const rfb = new FakeRfb();
  let shown = 0;
  onFirstPicture(rfb, () => shown++);
  rfb.rects = [{ picture: false }, { picture: true, ready: false }];
  assert.equal(rfb._framebufferUpdate(), false); // waits for the rest of the rectangle
  rfb.rects = [{ picture: true, ready: true }];
  assert.equal(rfb._framebufferUpdate(), true);
  await settle();
  assert.equal(shown, 0); // read, not yet drawn
  rfb.flushed[0]();
  await settle();
  assert.equal(shown, 1);
  rfb.rects = [{ picture: true, ready: true }];
  rfb._framebufferUpdate();
  await settle();
  assert.deepEqual([shown, rfb.flushed.length], [1, 1]);
  assert.equal(Object.hasOwn(rfb, "_framebufferUpdate"), false); // noVNC's own again
});
