// The PC's pointer drawn at the picture's own scale, so it sits on the picture as it does on the
// PC: smaller when the picture is shrunk to fit, bigger when the picture is enlarged.
import { drawPointer } from "./drawn.js";
import { hookPointer, isPcPointer, noVncFloats } from "./novnc-cursor.js";
import { pixelsOf, resample } from "./resample.js";
import { pictureScale, watchScale } from "./scale.js";

// The smallest image, in CSS px. Windows draws its arrow in about the top 60% of the pointer's
// square image, so 14 px keeps the arrow about 8 px tall: still small, but findable. Without it, a
// 1920 px wide screen fitted to a 390 px phone (scale 0.2) leaves a 32 px pointer 6 px, its arrow
// under 4. A pointer smaller than this on the PC itself keeps its own size.
const SMALLEST = 14;
// Chrome and Firefox ignore a cursor image wider or taller than 128 CSS px (MDN, "cursor": Icon
// size limits; Chromium ui/base/cursor/cursor.cc kMaximumCursorDIPSize).
const LARGEST = 128;

function factorFor({ w, h }, scale) {
  const side = Math.max(w, h);
  return Math.min(Math.max(scale, Math.min(1, SMALLEST / side)), LARGEST / side);
}

// The image at `factor`, and the same image at the screen's device pixels (null where they are
// the same pixels). Rounding those down keeps the image within LARGEST once the browser divides
// them by the ratio.
function scaled(image, factor) {
  const w = Math.max(1, Math.round(image.w * factor));
  const h = Math.max(1, Math.round(image.h * factor));
  const hotx = Math.min(w - 1, Math.round(image.hotx * factor));
  const hoty = Math.min(h - 1, Math.round(image.hoty * factor));
  const ratio = devicePixelRatio;
  const device = (side) => Math.floor(side * ratio) || 1;
  const sharp = ratio === 1 ? null : resample(image, device(w), device(h));
  const same = w === image.w && h === image.h;
  return [{ w, h, hotx, hoty, rgba: same ? image.rgba : pixelsOf(resample(image, w, h)) }, sharp];
}

export function scalePointer(rfb) {
  let image = null;
  const draw = () => {
    if (!image) return;
    if (!isPcPointer(image)) return show(image, null); // shown as noVNC has it
    show(...scaled(image, factorFor(image, pictureScale(pointer.picture))));
  };
  const pointer = hookPointer(rfb, (next) => {
    image = next;
    draw();
  });
  const drawn = noVncFloats ? drawPointer(rfb, pointer.host, pointer.picture) : null;
  const show = (shown, sharp) => {
    pointer.show(shown, sharp);
    drawn?.show(shown, sharp);
  };
  const stopScale = watchScale(pointer.picture, draw);
  rfb.addEventListener("disconnect", () => {
    stopScale();
    drawn?.stop();
  }, { once: true });
}
