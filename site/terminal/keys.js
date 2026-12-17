// The row of keys a phone's keyboard lacks, under the terminal on a touch screen: Esc, Tab,
// Ctrl+C and the arrows. A tap on one leaves the focus, and so the phone's keyboard, where it is.
import { setLabel } from "../i18n/text.js";
import { arrowKeys, KEYS } from "./frames.js";
import { term } from "./term.js";

const arrow = (direction, label) => [label, () => arrowKeys(direction, term.modes.applicationCursorKeysMode),
  `typing.arrow.${direction}`];

const ROW = [
  ["Esc", () => KEYS.esc],
  ["Tab", () => KEYS.tab],
  ["Ctrl+C", () => KEYS.ctrlC],
  arrow("left", "←"), arrow("up", "↑"), arrow("down", "↓"), arrow("right", "→"),
];

export function renderTermKeys(row, sendKeys) {
  row.addEventListener("mousedown", (event) => event.preventDefault());
  row.replaceChildren(...ROW.map(([text, keys, label]) => {
    const button = Object.assign(document.createElement("button"), { type: "button", className: "btn key", textContent: text });
    if (label) setLabel(button, label);
    button.onclick = () => sendKeys(keys());
    return button;
  }));
}
