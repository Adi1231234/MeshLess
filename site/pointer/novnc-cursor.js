// The one file that reaches into noVNC for the pointer (monitors/novnc-desktop.js does for the
// monitors), because noVNC 1.7.0 (pinned in index.html) has no public way to size the PC's
// pointer. RFB hands every pointer image to its Cursor (`_cursor`, from core/util/cursor.js) as
// change(rgba, hotx, hoty, w, h), drawn one image pixel to one CSS pixel: as a CSS cursor on the
// picture (`_target`), or, where cursor.js picks its fallback (a touch screen), as a canvas
// floating on the page (`_canvas`) where the finger last was. Its mark for a hidden pointer is
// RFB.cursors.dot. Every spot RFB sends the PC goes through _sendMouse(x, y, mask), in the
// picture's CSS pixels, which its Display turns into the PC's with absX and absY.
// Read this again when the pinned noVNC version changes.
import RFB from "novnc/core/rfb.js";
import { isTouchDevice, supportsCursorURIs } from "novnc/core/util/browser.js";

// cursor.js's own choice of its floating canvas, made once when it loads.
export const noVncFloats = !supportsCursorURIs || isTouchDevice;

// Whether an image is the PC's own pointer: not empty (a hidden one), nor noVNC's dot for it.
export const isPcPointer = (image) => image.w > 0 && image.rgba !== RFB.cursors.dot.rgbaPixels;

// Takes every image noVNC would show, and returns the picture, the element it sits in, and a
// function that shows an image instead as a CSS cursor. Where noVNC would float its canvas,
// that canvas never shows: the page draws the pointer on the picture itself (drawn.js).
export function hookPointer(rfb, onImage) {
  const cursor = rfb._cursor;
  const change = cursor.change.bind(cursor);
  cursor.change = (rgba, hotx, hoty, w, h) => onImage({ rgba, hotx, hoty, w, h });
  if (noVncFloats) cursor._canvas.style.display = "none";
  const show = (image, sharp) => {
    change(image.rgba, image.hotx, image.hoty, image.w, image.h);
    if (image.w && sharp && !noVncFloats) sharpen(cursor._target, image, sharp);
  };
  return { picture: cursor._target, host: rfb._target, show };
}

// `sharp` is the same image drawn at the screen's own pixels, so a scaled laptop screen does not
// blow up a small image into a blur. A browser without image-set() in `cursor` ignores this and
// keeps noVNC's url() cursor.
function sharpen(picture, image, sharp) {
  const set = `image-set(url(${sharp.toDataURL()}) ${devicePixelRatio}x)`;
  picture.style.cursor = `${set} ${image.hotx} ${image.hoty}, default`;
}

// Calls onSpot with every spot sent to the PC, in the PC's pixels, and whenever the part of the
// PC's screen on show moves (a picture at its real size, dragged by a finger).
export function watchSpot(rfb, onSpot) {
  const display = rfb._display;
  const send = rfb._sendMouse.bind(rfb);
  rfb._sendMouse = (x, y, mask) => {
    send(x, y, mask);
    onSpot({ x: display.absX(x), y: display.absY(y) });
  };
  const move = display.viewportChangePos.bind(display);
  display.viewportChangePos = (dx, dy) => {
    move(dx, dy);
    onSpot();
  };
}

// Where a spot of the PC's screen is on the picture, in CSS pixels from its top left corner.
export function onPicture(rfb, spot) {
  const { scale, _viewportLoc: shown } = rfb._display;
  return { x: (spot.x - shown.x) * scale, y: (spot.y - shown.y) * scale };
}
