// How big the PC's picture is on a touch screen: fitted whole (the default), or at its real
// size in a view the finger moves. noVNC turns a pinch into Ctrl+wheel on the PC and has no
// local zoom of its own, so a button switches between the two sizes it does have: a scaled
// picture, and a clipped one with a dragged viewport (one finger then moves the picture).
import { $ } from "../dom.js";
import { touchScreen } from "./coarse.js";

const SAVED = "meshless.picture"; // "fit" or "real"

export function sizePicture(rfb) {
  const real = touchScreen() && localStorage.getItem(SAVED) === "real";
  rfb.scaleViewport = !real; // scaling trumps clipping in noVNC, so it is turned off first
  rfb.clipViewport = real;
  rfb.dragViewport = real;
  $("zoom").setAttribute("aria-pressed", String(real));
}

export function setupZoom(currentRfb) {
  $("zoom").onclick = () => {
    const real = $("zoom").getAttribute("aria-pressed") !== "true";
    localStorage.setItem(SAVED, real ? "real" : "fit");
    const rfb = currentRfb();
    if (rfb) sizePicture(rfb);
  };
}
