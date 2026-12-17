// Which key is the paste shortcut, and the fields of a keydown to make it again for noVNC.
// No browser needed, so it is tested in Node (paste-key.test.js).

// Ctrl+V by the physical key, so it is found whatever this computer's layout (on a Hebrew one
// the key is "ה"). Not with Alt (AltGr is Ctrl+Alt on Windows), nor with Win or Cmd, which
// noVNC sends to the PC as its Windows key.
export const isPasteKey = (e) => e.code === "KeyV" && e.ctrlKey && !e.altKey && !e.metaKey;

// What noVNC reads of a keydown (its key, code, modifiers and lock states), as a KeyboardEvent's
// init, so the event made from it is handled as the original would have been.
export function keyCopy(e) {
  return {
    key: e.key, code: e.code, location: e.location, repeat: e.repeat,
    ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey,
    modifierCapsLock: e.getModifierState("CapsLock"), modifierNumLock: e.getModifierState("NumLock"),
    bubbles: true, cancelable: true,
  };
}
