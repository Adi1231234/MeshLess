// The Windows-key button over the screen: a sheet of the Windows key and its common shortcuts,
// for when the key itself cannot reach the PC (it does only while all shortcuts go to the PC).
import { renderTexts, setLabel, setText } from "../i18n/text.js";
import { $ } from "../lib/dom.js";
import { COMBOS, sendWinCombo } from "./combos.js";

// The button goes in the screen's bar, before "all shortcuts"; the sheet with the page's others.
const BUTTON = `<button id="win-key" class="btn icon" data-live disabled aria-haspopup="dialog">
  <svg class="i"><use href="#i-windows"/></svg></button>`;
const SHEET = `
  <dialog id="win-menu" class="sheet" aria-labelledby="win-menu-title" closedby="any">
    <h2 id="win-menu-title" data-i18n="winKey.title"></h2>
    <p data-i18n="winKey.text"></p>
    <div id="win-menu-keys" class="stack"></div>
    <form method="dialog" class="stack"><button class="btn" data-i18n="common.close"></button></form>
  </dialog>`;

function comboButton([text, key, written], use) {
  const button = Object.assign(document.createElement("button"), { type: "button", className: "btn" });
  const name = document.createElement("span");
  setText(name, text);
  const keys = Object.assign(document.createElement("kbd"), { dir: "ltr", textContent: written });
  button.append(name, keys);
  button.onclick = () => use(key);
  return button;
}

export function setupWinKey(currentRfb, focusScreen) {
  $("keys").insertAdjacentHTML("beforebegin", BUTTON);
  document.body.insertAdjacentHTML("beforeend", SHEET);
  const menu = $("win-menu");
  setLabel($("win-key"), "winKey.button");
  renderTexts(menu); // later, with the whole page when the language changes
  const use = (key) => {
    menu.close();
    const rfb = currentRfb();
    if (rfb) sendWinCombo(rfb, key);
    focusScreen(); // the keyboard's keys go on to the PC, which listens on the screen
  };
  $("win-menu-keys").replaceChildren(...COMBOS.map((combo) => comboButton(combo, use)));
  $("win-key").onclick = () => menu.showModal();
}
