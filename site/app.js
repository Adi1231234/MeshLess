// The page: the list of PCs, one PC's screen, terminal or files and the event log, each in a view of its
// own. The address names the view (lib/route.js): opening one adds a history entry, so the
// phone's Back button returns to the list, Forward opens it again, and a reload shows it again.
// The hub pushes the list each time it changes (list/live.js), so it is never asked for again.
// The parts of the page this file looks into itself (lib/markup.js): the icons, and the screen's,
// terminal's and files' views, whose Back and menu buttons it wires below.
import "./files/markup.js";
import "./icons/markup.js";
import "./screen/markup.js";
import "./terminal/markup.js";
import { setupLog, showLog } from "./events/log.js";
import { setupPicker } from "./i18n/picker.js";
import { languageReady } from "./i18n/setup.js";
import { setText } from "./i18n/text.js";
import { $, showView } from "./lib/dom.js";
import { revealPage } from "./lib/reveal.js";
import {
  leaveToList,
  openedFromList,
  pushLog,
  pushScreen,
  replaceWithList,
  routedFiles,
  routedFolder,
  routedLog,
  routedPc,
  routedTerminal,
} from "./lib/route.js";
import { listDevices, openablePc } from "./list/devices.js";
import { watchDevices } from "./list/live.js";
import { drawSkeleton } from "./list/skeleton.js";
import { openMenu } from "./manage/actions.js";
import { setupAddPc } from "./manage/add-pc.js";
import { setupRestore } from "./restore/restore.js";
import { leaveFullscreen } from "./screen/fullscreen.js";
import { setupSwitcher } from "./theme/switcher.js";

// The screen view's module (noVNC and the rest, screen/view.js) once it has loaded.
let screen = null;
const loadScreen = async () => (screen ??= await import("./screen/view.js"));
// The terminal view's (xterm.js and the rest, terminal/view.js), loaded when a terminal first opens.
let terminal = null;
const loadTerminal = async () => (terminal ??= await import("./terminal/view.js"));
// The files view's (files/view.js), loaded when a PC's files first open.
let files = null;
const loadFiles = async () => (files ??= await import("./files/view.js"));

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

// Leaves whichever of a screen, a terminal and files is open; `keep` is the one about to show.
function leavePc(keep) {
  if (keep !== screen) leaveScreen();
  if (keep !== terminal) terminal?.endTerminal();
  if (keep !== files) files?.endFiles();
}

// Shows the view the address names. A PC that is not listed, or cannot be opened now, leaves the
// list in its place, so history never says a screen is open while the list shows.
async function showRoute() {
  const log = routedLog();
  if (log !== null) {
    leavePc();
    return showLog(log);
  }
  const id = routedPc() ?? routedTerminal() ?? routedFiles();
  const device = id && openablePc(id);
  if (device && routedTerminal()) {
    leavePc(await loadTerminal());
    return terminal.showTerminal(device);
  }
  if (device && routedFiles()) {
    leavePc(await loadFiles());
    return files.showFiles(device, routedFolder());
  }
  if (device) {
    leavePc(await loadScreen());
    return screen.showScreen(device);
  }
  if (id) replaceWithList();
  if (document.body.dataset.view === "list") return;
  leavePc();
  showView("list");
}

function open(device) {
  if (routedPc() !== device.id) pushScreen(device.id);
  showRoute();
}

// Back from a screen, a terminal, files or the log: to the view it was opened from, else the list.
function backToList() {
  if (openedFromList()) return leaveToList(); // popstate then shows the list
  replaceWithList();
  showRoute();
}

drawSkeleton($("devices")); // while the page is still unseen, so it first shows in this layout
await languageReady; // before any text is written
setupPicker($("language"));
$("refresh").onclick = refresh;
$("disconnect").onclick = backToList;
$("term-back").onclick = backToList;
$("files-back").onclick = backToList;
$("log-back").onclick = backToList;
// The menu of the PC on show, as its card's "more" button opens it.
for (const more of ["screen-more", "term-more"]) {
  $(more).onclick = () => {
    const device = openablePc(routedPc() ?? routedTerminal());
    if (device) openMenu(device);
  };
}
$("show-log").onclick = () => {
  pushLog();
  showRoute();
};
addEventListener("popstate", showRoute);
// A closed tab tells the PC nothing: its screen helper ran on until the path timed out (26 s).
addEventListener("pagehide", () => leavePc());
setupAddPc();
setupRestore();
setupLog();
setupSwitcher();
greet();
await Promise.all([refresh(), revealPage()]); // the list was asked for by index.html already
showRoute(); // a reload, or an address with a screen or the log in it
watchDevices(open);
loadScreen(); // so a screen opens at once when a card is clicked
