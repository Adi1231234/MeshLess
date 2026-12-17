// The switcher's dialog: light, dark or the computer's setting as three buttons, then every
// palette as a card with its name, one line on what it is, and a small drawing of the PC list.
// Its texts are page texts (data-i18n), written by i18n/text.js now and at a change of language.
// The drawing carries its own `data-theme`, so it shows that palette's real colours in the mode
// the page is in now, not a copy of them. Built from the constants in palettes.js only.
import { MODES, PALETTES } from "./palettes.js";

const icon = (id) => `<svg class="i" aria-hidden="true"><use href="icons.svg#${id}"/></svg>`;

const card = (state) =>
  `<span class="p-card ${state}"><span class="p-tile"></span><span class="p-ink"></span><span class="p-dot"></span></span>`;

const drawing = (id) =>
  `<span class="preview" data-theme="${id}" aria-hidden="true">` +
  `<span class="p-top"><span class="p-ink"></span><span class="p-btn"></span></span>` +
  `${card("on")}${card("off")}</span>`;

const modeButton = ({ id, icon: glyph }) =>
  `<button type="button" class="choice mode" data-mode="${id}">${icon(glyph)}` +
  `<span data-i18n="theme.mode.${id}"></span></button>`;

const paletteButton = (id) =>
  `<button type="button" class="choice palette" data-palette="${id}">${drawing(id)}` +
  `<span class="name"><span data-i18n="theme.palette.${id}.name"></span>${icon("i-check")}</span>` +
  `<span class="about" data-i18n="theme.palette.${id}.about"></span></button>`;

export function appearanceDialog() {
  const dialog = document.createElement("dialog");
  dialog.className = "appearance";
  dialog.setAttribute("aria-labelledby", "appearance-title");
  dialog.innerHTML = `<div class="content">
    <header>
      <h2 id="appearance-title" data-i18n="theme.title"></h2>
      <button type="button" class="btn icon close" data-i18n-label="common.close">${icon("i-close")}</button>
    </header>
    <p data-i18n="theme.note"></p>
    <fieldset class="modes" data-i18n-label="theme.modes">${MODES.map(modeButton).join("")}</fieldset>
    <fieldset class="palettes" data-i18n-label="theme.palettes">${PALETTES.map(paletteButton).join("")}</fieldset>
  </div>`;
  return dialog;
}
