// Ctrl, Alt and Win from the keys row latch the way a phone's Shift does: a tap holds the key
// down on the PC, the next key sent goes with it, and then it is let go. A second tap lets go
// of a latched key alone (Win on its own opens the Start menu).
const latched = new Map(); // keysym -> its button

export function toggleModifier(rfb, keysym, button) {
  const down = !latched.has(keysym);
  rfb?.sendKey(keysym, null, down);
  if (down) latched.set(keysym, button);
  else latched.delete(keysym);
  button.setAttribute("aria-pressed", String(down));
}

export function releaseModifiers(rfb) {
  for (const [keysym, button] of latched) {
    rfb?.sendKey(keysym, null, false);
    button.setAttribute("aria-pressed", "false");
  }
  latched.clear();
}

// A press and release, with whatever is latched, which is then let go.
export function pressKey(rfb, keysym) {
  rfb?.sendKey(keysym);
  releaseModifiers(rfb);
}
