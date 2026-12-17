// The keys a phone keyboard does not have, in a row under the screen: Esc, Tab, Ctrl, Alt, Win,
// the arrows, Delete, Ctrl+Alt+Del, and F1 to F12 further along (the row scrolls sideways).
import KeyTable from "novnc/core/input/keysym.js";

const ARROWS = [["←", "XK_Left", "חץ שמאלה"], ["↑", "XK_Up", "חץ למעלה"], ["↓", "XK_Down", "חץ למטה"],
  ["→", "XK_Right", "חץ ימינה"]];

const SOFT_KEYS = [
  { label: "Esc", keysym: KeyTable.XK_Escape },
  { label: "Tab", keysym: KeyTable.XK_Tab },
  { label: "Ctrl", keysym: KeyTable.XK_Control_L, latch: true },
  { label: "Alt", keysym: KeyTable.XK_Alt_L, latch: true },
  { label: "Win", keysym: KeyTable.XK_Super_L, latch: true },
  ...ARROWS.map(([label, name, aria]) => ({ label, keysym: KeyTable[name], aria })),
  { label: "Del", keysym: KeyTable.XK_Delete },
  { label: "Ctrl+Alt+Del", ctrlAltDel: true },
  ...Array.from({ length: 12 }, (_, i) => ({ label: `F${i + 1}`, keysym: KeyTable.XK_F1 + i })),
];

// Adds a button per key to `row`; `use(key, button)` runs when one is tapped.
export function renderSoftKeys(row, use) {
  for (const key of SOFT_KEYS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = key.latch ? "btn key toggle" : "btn key";
    button.textContent = key.label;
    if (key.aria) button.setAttribute("aria-label", key.aria);
    if (key.latch) button.setAttribute("aria-pressed", "false");
    button.onclick = () => use(key, button);
    row.append(button);
  }
}
