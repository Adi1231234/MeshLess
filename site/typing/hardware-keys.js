// Keys from a keyboard that names them (a Bluetooth keyboard on a phone): noVNC's own Keyboard
// handler on the hidden field, wired as noVNC's client wires it (app/ui.js, touchKeyboard). It
// sends every key it can name, arrows and F-keys included, with its code (so the PC gets the
// scan code) and stops the event, so the field's text does not change and the text path
// (phone-keyboard.js) sends nothing for it. A key it cannot name (an on-screen keyboard's
// keyCode 229) changes the text, and only the text path sends it. Never both.
import Keyboard from "novnc/core/input/keyboard.js";

const isModifier = (keysym) => keysym >= 0xffe1 && keysym <= 0xffee; // XK_Shift_L to XK_Hyper_R

// `send(keysym, code, down)` sends one key change; `afterKey()` runs once a key that is not a
// modifier is let go (a Ctrl latched in the keys row goes with that one key).
export function readKeys(field, send, afterKey) {
  const keyboard = new Keyboard(field);
  keyboard.onkeyevent = (keysym, code, down) => {
    send(keysym, code, down);
    if (!down && !isModifier(keysym)) afterKey();
  };
  keyboard.grab();
}
