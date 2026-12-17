// How much the picture is scaled on the page: CSS pixels per pixel of the PC's screen.
export const pictureScale = (picture) =>
  picture.width ? picture.getBoundingClientRect().width / picture.width : 0;

// The screen's device pixels per CSS pixel changes (a window moved to another monitor, the
// browser's zoom); a media query for the current ratio stops matching then, the way MDN suggests.
function watchPixelRatio(onChange) {
  let query;
  const changed = () => {
    listen();
    onChange();
  };
  const listen = () => {
    query = matchMedia(`(resolution: ${devicePixelRatio}dppx)`);
    query.addEventListener("change", changed, { once: true });
  };
  listen();
  return () => query.removeEventListener("change", changed);
}

// Calls onChange whenever the scale may have changed: the picture's box resized (the window,
// turning a phone, its keyboard, full screen, fit or real size) or noVNC gave its canvas another
// number of pixels (the PC's screen size). Returns a function that stops watching.
export function watchScale(picture, onChange) {
  const box = new ResizeObserver(() => onChange());
  box.observe(picture);
  const pixels = new MutationObserver(() => onChange());
  pixels.observe(picture, { attributes: true, attributeFilter: ["width", "height"] });
  const stopRatio = watchPixelRatio(onChange);
  return () => {
    box.disconnect();
    pixels.disconnect();
    stopRatio();
  };
}
