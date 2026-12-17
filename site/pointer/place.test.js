import assert from "node:assert/strict";
import { test } from "node:test";
import { placeOf } from "./place.js";

const host = { left: 0, top: 60, width: 390, height: 700 };
const picture = { left: 2, top: 300, width: 386, height: 217 }; // centred in the host

test("the hotspot lands on the spot, counted from the host's corner", () => {
  assert.deepEqual(placeOf(picture, host, { x: 100, y: 50 }, { x: 0, y: 0 }), { x: 102, y: 290 });
  assert.deepEqual(placeOf(picture, host, { x: 100, y: 50 }, { x: 4, y: 3 }), { x: 98, y: 287 });
});

test("a spot outside the part of the picture on show is not drawn", () => {
  const hot = { x: 0, y: 0 };
  assert.equal(placeOf(picture, host, { x: -1, y: 10 }, hot), null);
  assert.equal(placeOf(picture, host, { x: 10, y: 217 }, hot), null);
  assert.equal(placeOf(picture, host, { x: 386, y: 10 }, hot), null);
  assert.deepEqual(placeOf(picture, host, { x: 0, y: 0 }, hot), { x: 2, y: 240 });
});
