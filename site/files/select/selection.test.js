import assert from "node:assert/strict";
import { test } from "node:test";
import { all, empty, extend, kept, moveTo, only, toggle } from "./selection.js";

const order = ["a", "b", "c", "d", "e"];
const names = (state) => [...state.selected].sort();

test("a click selects one, Ctrl adds and drops", () => {
  let state = only("b");
  assert.deepEqual(names(state), ["b"]);
  state = toggle(state, "d");
  assert.deepEqual(names(state), ["b", "d"]);
  state = toggle(state, "b");
  assert.deepEqual(names(state), ["d"]);
  assert.equal(state.anchor, "b");
});

test("Shift selects the run from the anchor, either way, and Ctrl+Shift adds it", () => {
  assert.deepEqual(names(extend(only("d"), order, "b")), ["b", "c", "d"]);
  assert.deepEqual(names(extend(only("b"), order, "d")), ["b", "c", "d"]);
  assert.deepEqual(names(extend(toggle(only("a"), "d"), order, "e", true)), ["a", "d", "e"]);
  assert.deepEqual(names(extend(empty(), order, "c")), ["c"]);
});

test("the arrows move the focus, select, extend or leave the selection", () => {
  const start = only("b");
  assert.deepEqual(names(moveTo(start, order, 2)), ["c"]);
  assert.deepEqual(names(moveTo(start, order, 3, { shift: true })), ["b", "c", "d"]);
  const moved = moveTo(start, order, 3, { ctrl: true });
  assert.deepEqual([names(moved), moved.focus], [["b"], "d"]);
  assert.equal(moveTo(start, order, 99).focus, "e");
  assert.equal(moveTo(start, order, -1).focus, "a");
  assert.deepEqual(moveTo(start, [], 0), start);
});

test("all selects every entry; a new listing keeps only what is still there", () => {
  assert.deepEqual(names(all(empty(), order)), order);
  const state = kept(extend(only("b"), order, "d"), ["a", "c", "e"]);
  assert.deepEqual([names(state), state.anchor, state.focus], [["c"], null, null]);
});
