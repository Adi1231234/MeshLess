// A short list of the touch gestures, shown once, the first time a screen goes live on a
// touch screen. The gestures are noVNC's own (core/rfb.js, _handleGesture).
import { $ } from "../dom.js";
import { touchScreen } from "./coarse.js";

const SEEN = "meshless.touch-hint-seen";

export function setupHint() {
  $("viewer").addEventListener("screenstate", ({ detail }) => {
    if (detail !== "live" || !touchScreen() || localStorage.getItem(SEEN)) return;
    localStorage.setItem(SEEN, "1");
    $("hint").showModal();
  });
}
