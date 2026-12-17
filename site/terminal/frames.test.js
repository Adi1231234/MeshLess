import assert from "node:assert/strict";
import { test } from "node:test";
import { arrowKeys, keysFrame, KEYS, sizeFrame } from "./frames.js";

test("keystrokes go as 0 and the text as typed, Hebrew too", () => {
  assert.equal(keysFrame("whoami\r"), "0whoami\r");
  assert.equal(keysFrame("שלום"), "0שלום");
  assert.equal(keysFrame(KEYS.ctrlC), "0\x03");
});

test("a size goes as 1 and the columns and rows in JSON", () => {
  assert.equal(sizeFrame(120, 30), '1{"columns":120,"rows":30}');
});

test("arrows follow the cursor-keys mode the program asked for", () => {
  assert.equal(arrowKeys("up", false), "\x1b[A");
  assert.equal(arrowKeys("left", true), "\x1bOD");
});
