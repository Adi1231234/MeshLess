// The page: the list of PCs, and one PC's screen in a view of its own. Opening a screen adds a
// history entry, so the phone's Back button returns to the list as well.
import { setupPicker } from "./i18n/picker.js";
import { languageReady } from "./i18n/setup.js";
import { setText } from "./i18n/text.js";
import { setupKeyCapture } from "./keyboard/capture.js";
import { $, showView } from "./lib/dom.js";
import { revealPage } from "./lib/reveal.js";
import { listDevices } from "./list/devices.js";
import { setupAddPc } from "./manage/add-pc.js";
import { DEVICES_CHANGED } from "./manage/changed.js";
import { leaveFullscreen, setupFullscreen } from "./screen/fullscreen.js";
import { ctrlAltDel, currentRfb, endScreen, focusScreen, retryScreen, showScreen } from "./screen/screen.js";
import { setupSwitcher } from "./theme/switcher.js";
import { setupTouch } from "./touch/setup.js";
import { setupTyping } from "./typing/setup.js";
import { keepLocalWinKey } from "./win-key/local-win.js";
import { setupWinKey } from "./win-key/menu.js";

function greet() {
  const hour = new Date().getHours();
  const greetings = [[5, "night"], [12, "morning"], [17, "afternoon"], [21, "evening"], [24, "night"]];
  setText($("hello"), `greeting.${greetings.find(([until]) => hour < until)[1]}`);
}

const refresh = () => listDevices(open);

function open(device) {
  if (!history.state?.screen) history.pushState({ screen: true }, "");
  showScreen(device);
}

function backToList() {
  leaveFullscreen();
  endScreen();
  showView("list");
  refresh();
}

await languageReady; // before any text is written
setupPicker($("language"));
$("refresh").onclick = refresh;
$("disconnect").onclick = () => (history.state?.screen ? history.back() : backToList());
$("cad").onclick = ctrlAltDel;
$("retry").onclick = retryScreen;
addEventListener("popstate", backToList);
// A closed tab tells the PC nothing: its screen helper ran on until the path timed out (26 s).
addEventListener("pagehide", endScreen);
addEventListener(DEVICES_CHANGED, refresh);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && document.body.dataset.view === "list") refresh();
});
setupFullscreen();
setupKeyCapture(focusScreen);
setupWinKey(currentRfb, focusScreen);
keepLocalWinKey();
setupTouch(currentRfb);
setupTyping(currentRfb);
setupAddPc();
setupSwitcher();
greet();
refresh();
revealPage();
