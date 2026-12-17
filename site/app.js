// The page: the list of PCs, and one PC's screen in a view of its own. Opening a screen adds a
// history entry, so the phone's Back button returns to the list as well.
import { listDevices } from "./devices.js";
import { $, showView } from "./dom.js";
import { leaveFullscreen, setupFullscreen } from "./fullscreen.js";
import { setupAddPc } from "./manage/add-pc.js";
import { DEVICES_CHANGED } from "./manage/changed.js";
import { ctrlAltDel, endScreen, retryScreen, showScreen } from "./screen.js";

function greet() {
  const hour = new Date().getHours();
  const greetings = [[5, "לילה טוב"], [12, "בוקר טוב"], [17, "צהריים טובים"], [21, "ערב טוב"], [24, "לילה טוב"]];
  $("hello").textContent = greetings.find(([until]) => hour < until)[1];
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

$("refresh").onclick = refresh;
$("disconnect").onclick = () => (history.state?.screen ? history.back() : backToList());
$("cad").onclick = ctrlAltDel;
$("retry").onclick = retryScreen;
addEventListener("popstate", backToList);
addEventListener(DEVICES_CHANGED, refresh);
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && document.body.dataset.view === "list") refresh();
});
setupFullscreen();
setupAddPc();
greet();
refresh();
