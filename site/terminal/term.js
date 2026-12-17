// The terminal on the page: xterm.js 6.0.0 and its fit add-on (their files in ../xterm/, as npm
// has them less the source map line), loaded with this module, so only once a terminal first opens. It fills
// its box and follows the box's size; each new size is told through `onResize`.
import { FitAddon } from "../xterm/addon-fit.mjs";
import { Terminal } from "../xterm/xterm.mjs";

document.head.append(Object.assign(document.createElement("link"), {
  rel: "stylesheet", href: new URL("../xterm/xterm.css", import.meta.url),
}));

// The palette's band (dark in every palette), as the screen's stage has it.
function bandTheme() {
  const style = getComputedStyle(document.documentElement);
  const color = (name) => style.getPropertyValue(name).trim();
  return { background: color("--color-band"), foreground: color("--color-band-ink"), cursor: color("--color-band-accent") };
}

export const term = new Terminal({
  // Consolas has no Hebrew or Arabic; Courier New, next, has both on Windows.
  fontFamily: 'Consolas, "Cascadia Mono", "Courier New", ui-monospace, monospace',
  fontSize: 14,
  cursorBlink: true,
  scrollback: 5000,
});
const fit = new FitAddon();
term.loadAddon(fit);

// Opened in `box` the first time it is on show (xterm measures its font there), then fitted to
// the box whenever the box changes size: the window, a phone turned, its keyboard opening.
export function showTerm(box) {
  term.options.theme = bandTheme();
  if (term.element) return fit.fit();
  term.open(box);
  new ResizeObserver(() => box.clientWidth && fit.fit()).observe(box);
  fit.fit();
}
