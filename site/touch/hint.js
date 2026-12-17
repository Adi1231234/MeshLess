// A short list of the touch gestures, shown once, the first time a screen goes live on a
// touch screen. The gestures are noVNC's own (core/rfb.js, _handleGesture).
import { $ } from "../lib/dom.js";
import { onScreenState } from "../screen/screen.js";
import { touchScreen } from "./coarse.js";

const SEEN = "meshless.touch-hint-seen";

export function setupHint() {
  onScreenState((state) => {
    if (state !== "live" || !touchScreen() || localStorage.getItem(SEEN)) return;
    localStorage.setItem(SEEN, "1");
    $("hint").showModal();
  });
}
