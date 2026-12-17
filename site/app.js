// The page: the list of PCs, and one PC's screen in a view of its own. Opening a screen adds a
// history entry, so the phone's Back button returns to the list as well.
import { setupPicker } from "./i18n/picker.js";
import { languageReady } from "./i18n/setup.js";
import { setText } from "./i18n/text.js";
import { $, showView } from "./lib/dom.js";
import { revealPage } from "./lib/reveal.js";
import { listDevices } from "./list/devices.js";
import { drawSkeleton } from "./list/skeleton.js";
import { setupAddPc } from "./manage/add-pc.js";
import { DEVICES_CHANGED } from "./manage/changed.js";
import { leaveFullscreen } from "./screen/fullscreen.js";
import { setupSwitcher } from "./theme/switcher.js";

// The screen view's module (noVNC and the rest, screen/view.js) once it has loaded.
let screen = null;
const loadScreen = async () => (screen ??= await import("./screen/view.js"));

function greet() {
  const hour = new Date().getHours();
  const greetings = [[5, "night"], [12, "morning"], [17, "afternoon"], [21, "evening"], [24, "night"]];
  setText($("hello"), `greeting.${greetings.find(([until]) => hour < until)[1]}`);
}

const refresh = () => listDevices(open);

async function open(device) {
  if (!history.state?.screen) history.pushState({ screen: true }, "");
  (await loadScreen()).showScreen(device);
}

function backToList() {
  leaveFullscreen();
  screen?.endScreen();
  showView("list");
  refresh();
}

drawSkeleton($("devices")); // while the page is still unseen, so it first shows in this layout
await languageReady; // before any text is written
setupPicker($("language"));
$("refresh").onclick = refresh;
$("disconnect").onclick = () => (history.state?.screen ? history.back() : backToList());
addEventListener("popstate", backToList);
// A closed tab tells the PC nothing: its screen helper ran on until the path timed out (26 s).
addEventListener("pagehide", () => screen?.endScreen());
addEventListener(DEVICES_CHANGED, refresh);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && document.body.dataset.view === "list") refresh();
});
setupAddPc();
setupSwitcher();
greet();
await Promise.all([refresh(), revealPage()]); // the list was asked for by index.html already
loadScreen(); // so a screen opens at once when a card is clicked
