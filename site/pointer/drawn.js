// On a touch screen noVNC's pointer floats on the page where the finger last was: hidden until a
// first touch, left behind when the picture moves, and missing from a full-screen view. There the
// PC's pointer is drawn on the picture instead, where it is on the PC: the spot the page last sent
// the PC, or the one the PC told since (someone there moved it, pc-spot.js). With a mouse the
// pointer is a CSS cursor under that mouse, and is drawn only from a spot the PC told until the
// mouse here next moves on the picture.
import { noVncFloats, onPicture, watchSpot } from "./novnc-cursor.js";
import { watchPcSpot } from "./pc-spot.js";
import { placeOf } from "./place.js";
import { resample } from "./resample.js";

function pointerCanvas() {
  const canvas = document.createElement("canvas");
  Object.assign(canvas.style, { position: "absolute", pointerEvents: "none", userSelect: "none" });
  canvas.hidden = true;
  return canvas;
}

// Draws into `host`, the element holding the picture; returns show(image, sharp) for every image,
// as pointer.js scales it, and stop() for when the screen ends.
export function drawPointer(rfb, host, picture) {
  const canvas = pointerCanvas();
  host.append(canvas);
  let image = null;
  let spot = null; // in the PC's pixels; none before the page first sends one or the PC tells one
  let told = false; // the PC told it
  const place = () => {
    const box = (element) => element.getBoundingClientRect();
    const drawn = image?.w && spot && (noVncFloats || told);
    const at = drawn && placeOf(box(picture), box(host), onPicture(rfb, spot), {
      x: image.hotx, y: image.hoty });
    canvas.hidden = !at;
    picture.classList.toggle("pc-pointer-drawn", Boolean(at));
    if (at) Object.assign(canvas.style, { left: `${at.x}px`, top: `${at.y}px` });
  };
  watchSpot(rfb, (next) => {
    if (next) [spot, told] = [next, false];
    place();
  });
  watchPcSpot(rfb, (next) => {
    [spot, told] = [next, true];
    place();
  });
  // The picture re-centres in a resized host without changing its own size.
  const resized = new ResizeObserver(place);
  resized.observe(host);
  const show = (next, sharp) => {
    image = next;
    if (next.w) {
      // `sharp` is drawn at the screen's own pixels, so a phone does not blow up a small image.
      const pixels = sharp ?? resample(next, next.w, next.h);
      Object.assign(canvas, { width: pixels.width, height: pixels.height });
      canvas.getContext("2d").drawImage(pixels, 0, 0);
      Object.assign(canvas.style, { width: `${next.w}px`, height: `${next.h}px` });
    }
    place();
  };
  const stop = () => {
    resized.disconnect();
    canvas.remove();
  };
  return { show, stop };
}
