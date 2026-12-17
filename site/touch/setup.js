// Using a PC's screen with a finger: the picture size, the folding bar, the gesture hint.
import { setupBar } from "./bar.js";
import { setupHint } from "./hint.js";
import { setupZoom } from "./zoom.js";

export function setupTouch(currentRfb) {
  setupZoom(currentRfb);
  setupBar();
  setupHint();
}
