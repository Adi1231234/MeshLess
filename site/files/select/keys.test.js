import assert from "node:assert/strict";
import { test } from "node:test";
import { commandOf } from "./keys.js";

const press = (key, mods = {}) => commandOf({ key, ...mods });

test("the arrows, page keys, Home and End move", () => {
  assert.deepEqual(press("ArrowDown"), { command: "move", by: 1 });
  assert.deepEqual(press("ArrowUp", { shiftKey: true }), { command: "move", by: -1 });
  assert.deepEqual(press("PageDown"), { command: "move", by: 10 });
  assert.deepEqual(press("End", { ctrlKey: true }), { command: "move", to: "last" });
});

test("the action keys", () => {
  assert.deepEqual(press("Enter"), { command: "open" });
  assert.deepEqual(press("Delete"), { command: "delete" });
  assert.deepEqual(press("F2"), { command: "rename" });
  assert.deepEqual(press("Backspace"), { command: "up" });
  assert.deepEqual(press("ArrowUp", { altKey: true }), { command: "up" });
  assert.deepEqual(press("a", { ctrlKey: true }), { command: "all" });
  assert.deepEqual(press("A", { metaKey: true }), { command: "all" });
  assert.deepEqual(press(" "), { command: "toggle" });
  assert.deepEqual(press(" ", { ctrlKey: true }), { command: "toggle" });
  assert.deepEqual(press("Escape"), { command: "clear" });
  assert.deepEqual(press("ContextMenu"), { command: "menu" });
  assert.deepEqual(press("F10", { shiftKey: true }), { command: "menu" });
});

test("other keys, and the browser's own, are left alone", () => {
  for (const [key, mods] of [["x"], ["Tab"], ["ArrowLeft", { altKey: true }], ["Enter", { shiftKey: true }], ["c", { ctrlKey: true }]]) {
    assert.equal(press(key, mods), null, key);
  }
});
