import assert from "node:assert/strict";
import { test } from "node:test";
import { watchPcSpot } from "./pc-spot.js";

// Just enough of noVNC's RFB: it lists its encodings, and reads rectangles off their headers.
class FakeRfb {
  static messages = { clientEncodings: (sock, encodings) => sock.push(encodings) };
  constructor() {
    this._sock = [];
    this._FBU = {};
    this.ready = true;
    this.noVncRead = [];
  }
  _sendEncodings() {
    FakeRfb.messages.clientEncodings(this._sock, [7, -314]);
  }
  _handleRect() {
    this.noVncRead.push(this._FBU.encoding);
    return this.ready;
  }
  rect(x, y, width, height, encoding) {
    this._FBU = { x, y, width, height, encoding };
    return this._handleRect();
  }
}

function watched() {
  const rfb = new FakeRfb();
  const spots = [];
  watchPcSpot(rfb, (spot) => spots.push(spot));
  return { rfb, spots };
}

test("PointerPos is listed after noVNC's own encodings, each time, by a watched screen only", () => {
  const { rfb } = watched();
  rfb._sendEncodings();
  rfb._sendEncodings();
  assert.deepEqual(rfb._sock, [[7, -314, -232], [7, -314, -232]]);
  const other = new FakeRfb();
  other._sendEncodings();
  assert.deepEqual(other._sock, [[7, -314]]);
});

test("a PointerPos rectangle is a spot, and noVNC never sees it", () => {
  const { rfb, spots } = watched();
  assert.equal(rfb.rect(640, 360, 0, 0, -232), true);
  assert.equal(rfb.rect(0, 0, 0, 0, -232), true);
  assert.deepEqual(spots, [{ x: 640, y: 360 }, { x: 0, y: 0 }]);
  assert.deepEqual(rfb.noVncRead, []);
});

test("every other rectangle is noVNC's, read or still waiting for its bytes", () => {
  const { rfb, spots } = watched();
  assert.equal(rfb.rect(1, 2, 30, 40, 7), true);
  rfb.ready = false;
  assert.equal(rfb.rect(1, 2, 30, 40, 7), false);
  assert.deepEqual([spots, rfb.noVncRead], [[], [7, 7]]);
});

test("another view of the monitors forgets the spot, once read, and a refused one does not", () => {
  const { rfb, spots } = watched();
  rfb.rect(1, 3, 800, 600, -308); // y is the status: 3, no such view
  rfb.ready = false;
  rfb.rect(1, 0, 800, 600, -308);
  assert.deepEqual(spots, []);
  rfb.ready = true;
  rfb.rect(1, 0, 800, 600, -308);
  assert.deepEqual(spots, [null]);
});
