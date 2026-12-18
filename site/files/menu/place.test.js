import assert from "node:assert/strict";
import { test } from "node:test";
import { place } from "./place.js";

const size = { width: 200, height: 150 };
const room = { width: 1000, height: 600 };

test("a menu opens from the point towards the line's end and down", () => {
  assert.deepEqual(place({ x: 100, y: 100 }, size, room), { left: 100, top: 100 });
  assert.deepEqual(place({ x: 500, y: 100 }, size, room, true), { left: 300, top: 100 });
});

test("it turns the other way where it would leave the window", () => {
  assert.deepEqual(place({ x: 900, y: 500 }, size, room), { left: 700, top: 350 });
  assert.deepEqual(place({ x: 100, y: 100 }, size, room, true), { left: 100, top: 100 });
});

test("it stays inside a window too small for either way", () => {
  assert.deepEqual(place({ x: 150, y: 120 }, size, { width: 300, height: 200 }), { left: 92, top: 42 });
});
