// Pasting from a phone: the typing field's own Paste (a long press in it) and the Paste key in
// the keys row, which reads the clipboard. Either sends the text to the PC and presses Ctrl+V
// there, so the text arrives whole, lines and all, rather than typed character by character.
import KeyTable from "novnc/core/input/keysym.js";
import { $ } from "../lib/dom.js";
import { releaseModifiers } from "../typing/modifiers.js";
import { readLocalText } from "./read-local.js";

function pasteOnPc(rfb, text) {
  if (!rfb || !text) return;
  rfb.clipboardPasteFrom(text);
  rfb.sendKey(KeyTable.XK_Control_L, "ControlLeft", true);
  rfb.sendKey(KeyTable.XK_v, "KeyV"); // with its code: the scan code, whatever the PC's layout
  rfb.sendKey(KeyTable.XK_Control_L, "ControlLeft", false);
  releaseModifiers(rfb); // a key latched in the row went with it
}

export function pasteFromPhone(currentRfb) {
  $("typing").addEventListener("paste", (event) => {
    event.preventDefault(); // so the field's text does not change and is not typed as well
    pasteOnPc(currentRfb(), event.clipboardData.getData("text/plain"));
  });
  $("paste").onclick = async () => pasteOnPc(currentRfb(), await readLocalText());
}
