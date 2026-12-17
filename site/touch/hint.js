// A short list of the touch gestures, shown once, the first time a screen goes live on a
// touch screen. The gestures are noVNC's own (core/rfb.js, _handleGesture).
import { renderTexts } from "../i18n/text.js";
import { $ } from "../lib/dom.js";
import { onScreenState } from "../screen/screen.js";
import { touchScreen } from "./coarse.js";

const SEEN = "meshless.touch-hint-seen";

// Each gesture and what it does, as the keys of their texts under "touch.hint".
const GESTURES = [
  ["tap", "click"], ["longPress", "rightClick"], ["drag", "dragAction"], ["twoFingers", "scroll"],
  ["pinch", "zoom"], ["magnifier", "size"], ["keyboard", "typing"],
];

const gesture = ([name, action]) =>
  `<li><strong data-i18n="touch.hint.${name}"></strong> <span data-i18n="touch.hint.${action}"></span></li>`;

function hintDialog() {
  const dialog = document.createElement("dialog");
  dialog.id = "hint";
  dialog.className = "sheet";
  dialog.setAttribute("aria-labelledby", "hint-title");
  dialog.innerHTML =
    `<h2 id="hint-title" data-i18n="touch.hint.title"></h2><ul>${GESTURES.map(gesture).join("")}</ul>` +
    `<form method="dialog"><button class="btn primary" data-i18n="common.ok"></button></form>`;
  renderTexts(dialog);
  return dialog;
}

export function setupHint() {
  const dialog = hintDialog();
  $("viewer").append(dialog);
  onScreenState((state) => {
    if (state !== "live" || !touchScreen() || localStorage.getItem(SEEN)) return;
    localStorage.setItem(SEEN, "1");
    dialog.showModal();
  });
}
