// The full-screen button: the screen view fills the whole display, where the browser allows it
// (not on iPhone, which has no Fullscreen API for pages; the button is hidden there).
import { $ } from "./dom.js";

export function setupFullscreen() {
  const button = $("fullscreen");
  button.hidden = !document.fullscreenEnabled;
  button.onclick = () => (document.fullscreenElement ? document.exitFullscreen() : enterFullscreen());
  document.addEventListener("fullscreenchange", () =>
    button.setAttribute("aria-pressed", String(Boolean(document.fullscreenElement))));
}

export const enterFullscreen = async () => document.fullscreenElement || $("viewer").requestFullscreen();

export function leaveFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
}
