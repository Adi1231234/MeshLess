// The Windows key and the shortcuts made with it that the Windows-key menu sends, each as a
// keyboard would: Win held, the key pressed and let go, Win let go. Each key goes with its code,
// so the PC gets its scan code and the shortcut is the same whatever the PC's layout.
import KeyTable from "novnc/core/input/keysym.js";

const WIN = [KeyTable.XK_Super_L, "MetaLeft"];

// [name of the page's text, the key pressed with Win (none: Win alone), as it is written]
export const COMBOS = [
  ["winKey.start", null, "Win"],
  ["winKey.run", [KeyTable.XK_r, "KeyR"], "Win+R"],
  ["winKey.explorer", [KeyTable.XK_e, "KeyE"], "Win+E"],
  ["winKey.desktop", [KeyTable.XK_d, "KeyD"], "Win+D"],
  ["winKey.taskView", [KeyTable.XK_Tab, "Tab"], "Win+Tab"],
  ["winKey.settings", [KeyTable.XK_i, "KeyI"], "Win+I"],
  ["winKey.emoji", [KeyTable.XK_period, "Period"], "Win+."],
];

export function sendWinCombo(rfb, key) {
  rfb.sendKey(...WIN, true);
  if (key) rfb.sendKey(...key); // no down flag: noVNC sends the press and the release
  rfb.sendKey(...WIN, false);
}
