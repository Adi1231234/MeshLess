// What is copied on the PC lands in this computer's clipboard: noVNC raises "clipboard" with the
// text the PC announced and then sent. Chrome writes it while the page has the focus (the
// active tab has the clipboard-write permission); Firefox and Safari only during a person's
// action, which the Ctrl+C just pressed in the screen usually still is. Text that cannot be
// written yet waits for the page's focus or the person's next key or click, and newer text
// from the PC takes its place.
let waiting = null;

async function write() {
  const text = waiting;
  if (text === null || !document.hasFocus()) return;
  try {
    await navigator.clipboard.writeText(text);
    if (waiting === text) waiting = null;
  } catch {
    // not allowed now: the next focus, key or click tries again
  }
}

// Listens to one screen's noVNC.
export function copyFromPc(rfb) {
  rfb.addEventListener("clipboard", ({ detail }) => {
    waiting = detail.text;
    write();
  });
}

export function setupCopyFromPc() {
  window.addEventListener("focus", write);
  for (const type of ["keydown", "pointerdown"]) document.addEventListener(type, write, true);
}
