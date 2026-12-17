// CI runs it: node --test "site/**/*.test.js".
import assert from "node:assert/strict";
import test from "node:test";
import { isPasteKey, keyCopy } from "./paste-key.js";

const key = (fields) => ({
  code: "KeyV", key: "v", ctrlKey: true, altKey: false, metaKey: false, shiftKey: false,
  location: 0, repeat: false, getModifierState: (name) => name === "NumLock", ...fields,
});

test("Ctrl+V is the paste key by its physical key, on any layout", () => {
  assert.ok(isPasteKey(key({})));
  assert.ok(isPasteKey(key({ key: "ה" })));
  assert.ok(isPasteKey(key({ shiftKey: true })));
});

test("other keys and other modifiers are not", () => {
  assert.ok(!isPasteKey(key({ code: "KeyC" })));
  assert.ok(!isPasteKey(key({ ctrlKey: false })));
  assert.ok(!isPasteKey(key({ altKey: true }))); // AltGr+V
  assert.ok(!isPasteKey(key({ metaKey: true })));
});

test("the copy keeps what noVNC reads", () => {
  const copy = keyCopy(key({ key: "ה", repeat: true }));
  assert.equal(copy.key, "ה");
  assert.equal(copy.code, "KeyV");
  assert.equal(copy.ctrlKey, true);
  assert.equal(copy.repeat, true);
  assert.equal(copy.modifierNumLock, true);
  assert.equal(copy.modifierCapsLock, false);
  assert.equal(copy.bubbles, true);
});
