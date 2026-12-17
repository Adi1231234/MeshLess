// The one file that reaches into noVNC for the pointer (monitors/novnc-desktop.js does for the
// monitors), because noVNC 1.7.0 (pinned in index.html) has no public way to size the PC's
// pointer. RFB hands every pointer image to its Cursor (`_cursor`, from core/util/cursor.js) as
// change(rgba, hotx, hoty, w, h), drawn one image pixel to one CSS pixel: as a CSS cursor on the
// picture (`_target`), or on touch screens as a floating canvas (`_canvas`, in the page only
// then). Its mark for a hidden pointer is RFB.cursors.dot.
// Read this again when the pinned noVNC version changes.
import RFB from "novnc/core/rfb.js";

// Whether an image is the PC's own pointer: not empty (a hidden one), nor noVNC's dot for it.
export const isPcPointer = (image) => image.w > 0 && image.rgba !== RFB.cursors.dot.rgbaPixels;

// Takes every image noVNC would show, and returns the picture and a function that shows an image
// instead: noVNC's own change() keeps doing the rest (the hotspot, hiding, following a finger).
export function hookPointer(rfb, onImage) {
  const cursor = rfb._cursor;
  const change = cursor.change.bind(cursor);
  cursor.change = (rgba, hotx, hoty, w, h) => onImage({ rgba, hotx, hoty, w, h });
  const show = (image, sharp) => {
    change(image.rgba, image.hotx, image.hoty, image.w, image.h);
    if (image.w) sharpen(cursor, image, sharp);
  };
  return { picture: cursor._target, show };
}

// `sharp` is the same image drawn at the screen's own pixels (null when a CSS pixel is one device
// pixel), so a phone or a scaled laptop screen does not blow up a small image into a blur.
function sharpen(cursor, image, sharp) {
  const floating = cursor._canvas;
  if (floating.isConnected) {
    Object.assign(floating.style, { width: `${image.w}px`, height: `${image.h}px` });
    if (!sharp) return;
    Object.assign(floating, { width: sharp.width, height: sharp.height });
    floating.getContext("2d").drawImage(sharp, 0, 0);
  } else if (sharp) {
    // A browser without image-set() in `cursor` ignores this and keeps noVNC's url() cursor.
    const set = `image-set(url(${sharp.toDataURL()}) ${devicePixelRatio}x)`;
    cursor._target.style.cursor = `${set} ${image.hotx} ${image.hoty}, default`;
  }
}
