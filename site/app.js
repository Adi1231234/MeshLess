// The page: the list of PCs, and one PC's screen in a view of its own. The address names the view
// (lib/route.js): opening a screen adds a history entry, so the phone's Back button returns to the
// list, Forward opens the screen again, and a reload shows the screen it was on.
import { setupPicker } from "./i18n/picker.js";
import { languageReady } from "./i18n/setup.js";
import { setText } from "./i18n/text.js";
import { $, showView } from "./lib/dom.js";
import { revealPage } from "./lib/reveal.js";
import { openedFromList, pushScreen, replaceWithList, routedPc } from "./lib/route.js";
import { listDevices, openablePc } from "./list/devices.js";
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

function backToList() {
  leaveFullscreen();
  screen?.endScreen();
  showView("list");
  refresh();
}

// Shows the view the address names. A PC that is not listed, or cannot be opened now, leaves the
// list in its place, so history never says a screen is open while the list shows.
async function showRoute() {
  const id = routedPc();
  const device = id && openablePc(id);
  if (device) return (await loadScreen()).showScreen(device);
  if (id) replaceWithList();
  if (document.body.dataset.view !== "list") backToList();
}

function open(device) {
  if (routedPc() !== device.id) pushScreen(device.id);
  showRoute();
}

function leaveScreen() {
  if (openedFromList()) return history.back(); // popstate then shows the list
  replaceWithList();
  showRoute();
}

drawSkeleton($("devices")); // while the page is still unseen, so it first shows in this layout
await languageReady; // before any text is written
setupPicker($("language"));
$("refresh").onclick = refresh;
$("disconnect").onclick = leaveScreen;
addEventListener("popstate", showRoute);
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
showRoute(); // a reload, or an address with a screen in it
loadScreen(); // so a screen opens at once when a card is clicked
