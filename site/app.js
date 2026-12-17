// The page: the list of PCs, one PC's screen and the event log, each in a view of its own. The
// address names the view (lib/route.js): opening a screen or the log adds a history entry, so the
// phone's Back button returns to the list, Forward opens it again, and a reload shows it again.
// The hub pushes the list each time it changes (list/live.js), so it is never asked for again.
import { setupLog, showLog } from "./events/log.js";
import { setupPicker } from "./i18n/picker.js";
import { languageReady } from "./i18n/setup.js";
import { setText } from "./i18n/text.js";
import { $, showView } from "./lib/dom.js";
import { revealPage } from "./lib/reveal.js";
import { openedFromList, pushLog, pushScreen, replaceWithList, routedLog, routedPc } from "./lib/route.js";
import { listDevices, openablePc } from "./list/devices.js";
import { watchDevices } from "./list/live.js";
import { drawSkeleton } from "./list/skeleton.js";
import { setupAddPc } from "./manage/add-pc.js";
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

function leaveScreen() {
  leaveFullscreen();
  screen?.endScreen();
}

// Shows the view the address names. A PC that is not listed, or cannot be opened now, leaves the
// list in its place, so history never says a screen is open while the list shows.
async function showRoute() {
  const log = routedLog();
  if (log !== null) {
    leaveScreen();
    return showLog(log);
  }
  const id = routedPc();
  const device = id && openablePc(id);
  if (device) return (await loadScreen()).showScreen(device);
  if (id) replaceWithList();
  if (document.body.dataset.view === "list") return;
  leaveScreen();
  showView("list");
}

function open(device) {
  if (routedPc() !== device.id) pushScreen(device.id);
  showRoute();
}

// Back to the list from a screen or the log.
function backToList() {
  if (openedFromList()) return history.back(); // popstate then shows the list
  replaceWithList();
  showRoute();
}

drawSkeleton($("devices")); // while the page is still unseen, so it first shows in this layout
await languageReady; // before any text is written
setupPicker($("language"));
$("refresh").onclick = refresh;
$("disconnect").onclick = backToList;
$("log-back").onclick = backToList;
$("show-log").onclick = () => {
  pushLog();
  showRoute();
};
addEventListener("popstate", showRoute);
// A closed tab tells the PC nothing: its screen helper ran on until the path timed out (26 s).
addEventListener("pagehide", () => screen?.endScreen());
setupAddPc();
setupLog();
setupSwitcher();
greet();
await Promise.all([refresh(), revealPage()]); // the list was asked for by index.html already
showRoute(); // a reload, or an address with a screen or the log in it
watchDevices(open);
loadScreen(); // so a screen opens at once when a card is clicked
