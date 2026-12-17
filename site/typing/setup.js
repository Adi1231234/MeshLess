// Typing on the PC from a phone. The keyboard button opens the keys row and the phone's own
// keyboard; a key at the start of the row opens or closes the phone's keyboard alone. Both
// close when the screen stops being live.
import { $ } from "../dom.js";
import { readKeys } from "./hardware-keys.js";
import { pressKey, releaseModifiers, toggleModifier } from "./modifiers.js";
import { readTyping } from "./phone-keyboard.js";
import { renderSoftKeys } from "./softkeys.js";
import { followVisibleArea } from "./visible-area.js";

export function setupTyping(currentRfb) {
  const field = $("typing");
  const row = $("softkeys");
  const typing = () => document.activeElement === field;
  const press = (keysym) => pressKey(currentRfb(), keysym);
  // iOS opens its keyboard only for a focus() made inside the tap itself (WebKit bug 195884),
  // so nothing is awaited before it.
  const open = (on) => {
    row.hidden = !on;
    $("keyboard").setAttribute("aria-pressed", String(on));
    if (on) return field.focus();
    field.blur();
    releaseModifiers(currentRfb());
  };
  $("keyboard").onclick = () => open(row.hidden);
  $("phone-keyboard").onclick = () => (typing() ? field.blur() : field.focus());
  readTyping(field, press);
  readKeys(field, (keysym, code, down) => currentRfb()?.sendKey(keysym, code, down),
    () => releaseModifiers(currentRfb()));
  renderSoftKeys(row, (key, button) => {
    if (key.latch) return toggleModifier(currentRfb(), key.keysym, button);
    if (!key.ctrlAltDel) return press(key.keysym);
    currentRfb()?.sendCtrlAltDel();
    releaseModifiers(currentRfb());
  });
  const followFocus = (on) => {
    $("phone-keyboard").setAttribute("aria-pressed", String(on));
    const rfb = currentRfb();
    if (rfb) rfb.focusOnClick = !on; // a tap on the picture must not take the focus and close it
  };
  field.addEventListener("focus", () => followFocus(true));
  field.addEventListener("blur", () => followFocus(false));
  // Nor may a tap on a button: the field keeps the focus while the phone's keyboard is open.
  document.addEventListener("mousedown", (event) => typing() && event.preventDefault(), true);
  $("viewer").addEventListener("screenstate", ({ detail }) => detail !== "live" && open(false));
  followVisibleArea();
}
