// Typing from the phone's own keyboard. On-screen keyboards do not say which key was pressed
// (Android Chrome reports keyCode 229, "Unidentified"), so the keys are read from how the text
// of a hidden field changes, as noVNC's own client does: each deleted character is a BackSpace,
// each new one is sent as its keysym. The field always holds filler text, so that a BackSpace
// has something to delete.
import KeyTable from "novnc/core/input/keysym.js";
import keysyms from "novnc/core/input/keysymdef.js";
import { textChange } from "./text-change.js";

const FILLER = "_".repeat(100);

// A new line is the Return key. Any other character goes as its own keysym, never as the key
// it shares on a PC keyboard, so "@" stays "@" whatever the PC's layout (the pipe types it).
const keysymOf = (char) => (char === "\n" ? KeyTable.XK_Return : keysyms.lookup(char.codePointAt(0)));

export function readTyping(field, press) {
  let last = "";
  const refill = () => (field.value = last = FILLER);
  refill();
  field.addEventListener("input", () => {
    const { deleted, added } = textChange(last, field.value);
    for (let i = 0; i < deleted; i++) press(KeyTable.XK_BackSpace);
    for (const char of added) press(keysymOf(char));
    if (field.value.length > 2 * FILLER.length) refill();
    else if (field.value) last = field.value;
    else {
      // Android's keyboard sends nothing for BackSpace in an empty field, and sees text set
      // while it is open only once the field is focused again (noVNC's client does the same).
      refill();
      field.blur();
      setTimeout(() => field.focus());
    }
  });
  field.addEventListener("focus", () => field.setSelectionRange(field.value.length, field.value.length));
}
