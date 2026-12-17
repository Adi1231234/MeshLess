// On a Windows computer the Windows key stays with that computer unless the page holds the
// keyboard (all shortcuts to the PC): the browser hands the page the key's press but never its
// release, and Windows opens its own Start menu. Sent on, that press would hold Win down on the
// PC for good, and every later key there would make a Windows shortcut. So it stops here, before
// noVNC's listener on its canvas, and a note says how the key does reach the PC.
// A key pressed while Win is down is half of a shortcut that is this computer's (Win+. opens its
// emoji panel here), so it stops too, with its default: neither the PC nor the screen's text
// (text/edit-context.js) gets it as a key of its own.
import { isWindows } from "novnc/core/util/browser.js";
import { captureSupported, keysCaptured } from "../keyboard/capture.js";
import { showKeysHint } from "../keyboard/hint.js";
import { $ } from "../lib/dom.js";

const WIN_CODES = ["MetaLeft", "MetaRight", "OSLeft", "OSRight"]; // OS*: Firefox before 118

export function keepLocalWinKey() {
  if (!isWindows()) return; // elsewhere the browser gives the release too (Command on a Mac)
  $("screen").addEventListener("keydown", (event) => {
    if (keysCaptured()) return;
    if (WIN_CODES.includes(event.code)) {
      event.stopPropagation();
      if (!event.repeat) showKeysHint(captureSupported ? "winKey.hintCapture" : "winKey.hint");
    } else if (event.metaKey) {
      event.stopPropagation();
      event.preventDefault();
    }
  }, true);
}
