// The monitors button over the screen, shown only while the PC has more than one: a sheet with a
// small map of the monitors as Windows places them, to see one alone or all of them together.
// Monitors are numbered in the PC's order, the main one first (docs/protocol.md).
import { renderTexts, setLabel, setText } from "../i18n/text.js";
import { showKeysHint } from "../keyboard/hint.js";
import { $ } from "../lib/dom.js";
import { askDesktopSize, hookDesktopSize } from "./novnc-desktop.js";
import { ALL, monitorViews } from "./views.js";

// The button goes in the screen's bar, before Ctrl+Alt+Del; the sheet with the page's others.
const BUTTON = `<button id="monitor" class="btn" data-live disabled aria-haspopup="dialog" hidden>
  <svg class="i"><use href="#i-monitor"/></svg><span id="monitor-now"></span></button>`;
const SHEET = `
  <dialog id="monitor-menu" class="sheet" aria-labelledby="monitor-menu-title" closedby="any">
    <h2 id="monitor-menu-title" data-i18n="monitors.title"></h2>
    <p data-i18n="monitors.text"></p>
    <div id="monitor-map" class="monitor-map" dir="ltr"></div>
    <div class="stack">
      <button id="monitor-all" class="btn toggle" type="button" data-i18n="monitors.all"></button>
    </div>
    <form method="dialog" class="stack"><button class="btn" data-i18n="common.close"></button></form>
  </dialog>`;

let views = monitorViews(); // of the screen on show
let shown = null; // its noVNC

function monitorButton(screen, index, size) {
  const button = Object.assign(document.createElement("button"), { type: "button", className: "btn toggle" });
  const values = { n: index + 1, width: screen.width, height: screen.height };
  setLabel(button, index === 0 ? "monitors.primaryLabel" : "monitors.label", values);
  button.append(Object.assign(document.createElement("strong"), { textContent: values.n }));
  if (index === 0) {
    const main = document.createElement("small");
    setText(main, "monitors.primary");
    button.append(main);
  }
  const place = { x: [screen.x, size.width], y: [screen.y, size.height],
    w: [screen.width, size.width], h: [screen.height, size.height] };
  for (const [name, [part, of]] of Object.entries(place)) button.style.setProperty(`--${name}`, `${100 * part / of}%`);
  button.setAttribute("aria-pressed", views.choice() === screen.id);
  button.onclick = () => choose(screen.id);
  return button;
}

function render() {
  const monitors = views.monitors();
  $("monitor").hidden = monitors.length < 2;
  if (monitors.length < 2) return $("monitor-menu").close();
  const choice = views.choice();
  const index = monitors.findIndex((screen) => screen.id === choice);
  const now = index < 0 ? { key: "monitors.all" } : { key: "monitors.number", values: { n: index + 1 } };
  if (index < 0) setText($("monitor-now"), "monitors.allShort");
  else $("monitor-now").textContent = index + 1;
  setLabel($("monitor"), "monitors.button", { now });
  const size = views.allSize();
  $("monitor-map").style.setProperty("--ratio", size.width / size.height);
  $("monitor-map").replaceChildren(...monitors.map((screen, i) => monitorButton(screen, i, size)));
  $("monitor-all").setAttribute("aria-pressed", choice === ALL);
}

function choose(choice) {
  $("monitor-menu").close();
  if (shown && choice !== views.choice()) askDesktopSize(shown, views.ask(choice));
}

// Follows one connection's monitors, from before its first message.
export function followMonitors(rfb) {
  views = monitorViews();
  shown = rfb;
  render();
  hookDesktopSize(rfb, (message) => {
    if (shown !== rfb) return; // a screen no longer on show
    const notice = views.take(message);
    render();
    if (notice) showKeysHint(`monitors.${notice}`);
  });
}

export function setupMonitors() {
  $("cad").insertAdjacentHTML("beforebegin", BUTTON);
  document.body.insertAdjacentHTML("beforeend", SHEET);
  renderTexts($("monitor-menu")); // later, with the whole page when the language changes
  $("monitor").onclick = () => $("monitor-menu").showModal();
  $("monitor-all").onclick = () => choose(ALL);
}
