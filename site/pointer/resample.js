// A pointer image redrawn at another size with the browser's best smoothing, so a shrunk pointer
// keeps its outline instead of losing whole rows of pixels.
function canvasOf(width, height) {
  return Object.assign(document.createElement("canvas"), { width, height });
}

export function resample({ rgba, w, h }, width, height) {
  const source = canvasOf(w, h);
  source.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
  if (width === w && height === h) return source;
  const target = canvasOf(width, height);
  const context = target.getContext("2d");
  context.imageSmoothingQuality = "high";
  context.drawImage(source, 0, 0, width, height);
  return target;
}

export const pixelsOf = (canvas) =>
  canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
