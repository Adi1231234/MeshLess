// The switcher's dialog: light, dark or the computer's setting as three buttons, then every
// palette as a card with its name, one line on what it is, and a small drawing of the PC list.
// The drawing carries its own `data-theme`, so it shows that palette's real colours in the mode
// the page is in now, not a copy of them. Built from the constants in palettes.js only.
import { MODES, PALETTES } from "./palettes.js";

const icon = (id) => `<svg class="i" aria-hidden="true"><use href="#${id}"/></svg>`;

const card = (state) =>
  `<span class="p-card ${state}"><span class="p-tile"></span><span class="p-ink"></span><span class="p-dot"></span></span>`;

const drawing = (id) =>
  `<span class="preview" data-theme="${id}" aria-hidden="true">` +
  `<span class="p-top"><span class="p-ink"></span><span class="p-btn"></span></span>` +
  `${card("on")}${card("off")}</span>`;

const modeButton = ({ id, name, icon: glyph }) =>
  `<button type="button" class="choice mode" data-mode="${id}">${icon(glyph)}${name}</button>`;

const paletteButton = ({ id, name, description }) =>
  `<button type="button" class="choice palette" data-palette="${id}">${drawing(id)}` +
  `<span class="name">${name}${icon("i-check")}</span><span class="about">${description}</span></button>`;

export function appearanceDialog() {
  const dialog = document.createElement("dialog");
  dialog.className = "appearance";
  dialog.setAttribute("aria-labelledby", "appearance-title");
  dialog.innerHTML = `<div class="sheet">
    <header>
      <h2 id="appearance-title">תצוגה</h2>
      <button type="button" class="btn icon close" aria-label="סגירה">${icon("i-close")}</button>
    </header>
    <p>הבחירה נשמרת בדפדפן הזה. כל עוד לא בחרת מצב, התצוגה הולכת לפי הגדרת המחשב.</p>
    <fieldset class="modes" aria-label="מצב תצוגה">${MODES.map(modeButton).join("")}</fieldset>
    <fieldset class="palettes" aria-label="ערכת צבעים">${PALETTES.map(paletteButton).join("")}</fieldset>
  </div>`;
  return dialog;
}
