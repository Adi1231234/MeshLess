// "All shortcuts to the PC": in full screen the browser hands every key to the page (the
// Keyboard Lock API), so Win, Alt+Tab, Ctrl+W, F5 and the like reach the PC through noVNC
// instead of the browser or this computer. Chrome and Edge have it; elsewhere the button is
// hidden. Holding Esc for two seconds is the browser's own way out, and it leaves full screen.
import { $, isPressed, setPressed } from "../lib/dom.js";
import { enterFullscreen } from "../screen/fullscreen.js";
import { hideKeysHint, setupKeysHint, showKeysHint } from "./hint.js";

export const captureSupported = Boolean(navigator.keyboard?.lock) && document.fullscreenEnabled;

// Whether every key goes to the page now, the Windows key with the rest.
export const keysCaptured = () => isPressed($("keys"));

export function setupKeyCapture(focusScreen) {
  const button = $("keys");
  const show = (on) => {
    setPressed(button, on);
    if (on) showKeysHint("keys.hint");
    else hideKeysHint();
  };
  const release = () => {
    navigator.keyboard.unlock();
    show(false);
  };

  button.hidden = !captureSupported;
  setupKeysHint();
  if (!captureSupported) return; // and navigator.keyboard may not exist, so nothing below may run
  // The lock works only in full screen that the page asked for, so leaving it ends the lock.
  document.addEventListener("fullscreenchange", () => document.fullscreenElement || release());
  button.onclick = async () => {
    if (isPressed(button)) return release();
    try {
      await enterFullscreen();
      await navigator.keyboard.lock(); // no list: every key
    } catch {
      return release(); // full screen refused, or the lock was
    }
    show(true);
    focusScreen(); // noVNC listens on its canvas; the click left the focus on this button
  };
}
