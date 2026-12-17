// The short note over the screen about the keyboard (all shortcuts on, or where the Windows key
// went) or the PC's monitors (they changed, or a view was refused). It fades out by itself
// (keyboard.css) and starts over each time it is shown.
import { setText } from "../i18n/text.js";
import { $ } from "../lib/dom.js";

const hint = () => $("keys-hint");

export function showKeysHint(key) {
  setText(hint(), key);
  hint().hidden = false;
  for (const fade of hint().getAnimations()) {
    fade.cancel();
    fade.play();
  }
}

export const hideKeysHint = () => (hint().hidden = true);

export function setupKeysHint() {
  hint().onanimationend = hideKeysHint;
}
