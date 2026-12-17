// Ctrl+V in the screen pastes this computer's clipboard on the PC. The key is kept from noVNC
// while the browser carries out its own paste, whose paste event hands the page the clipboard's
// text with no permission asked: the person pressed paste. The text goes to the PC first
// (rfb.clipboardPasteFrom; the PC holds later keys until it has the text), then noVNC gets the
// key as if it had never waited, and the PC pastes the text it now has. Where the browser fires
// no paste event (Ctrl+V on a Mac is not paste there) the clipboard is read instead.
import { $ } from "../lib/dom.js";
import { isPasteKey, keyCopy } from "./paste-key.js";
import { readLocalText } from "./read-local.js";

export function pasteWithCtrlV(currentRfb) {
  const screen = $("screen");
  let waiting = null; // the Ctrl+V whose paste event has not come yet
  const finish = async (key, text) => {
    waiting = null;
    const pasted = await text;
    if (pasted) currentRfb()?.clipboardPasteFrom(pasted);
    key.target.dispatchEvent(new KeyboardEvent("keydown", key.init));
  };
  // Before noVNC's own listener on its canvas, inside this element.
  screen.addEventListener("keydown", (event) => {
    if (!event.isTrusted || !isPasteKey(event)) return; // the key made again goes on to noVNC
    event.stopPropagation(); // and not its default, which is the browser's paste
    const key = { target: event.target, init: keyCopy(event) };
    waiting = key;
    // The paste event comes in the same task as the key: by the next task it came, or never will.
    setTimeout(() => waiting === key && finish(key, readLocalText()));
  }, true);
  screen.addEventListener("paste", (event) => {
    if (!waiting) return;
    event.preventDefault();
    finish(waiting, event.clipboardData.getData("text/plain"));
  });
}
