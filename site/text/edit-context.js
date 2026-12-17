// Text that comes with no key of its own: what an input method composes (Hebrew, Arabic or
// Russian typed through one, Chinese, Japanese), the emoji panel's pick, dictation. noVNC reads
// only key presses on its canvas, and the canvas takes no text, so such text was lost. Now the
// canvas holds an EditContext, which the browser types text into: each finished piece goes to the
// PC character by character, each as its own keysym (the pipe types it), and the context empties.
// Keys noVNC sends cancel their default, so plain typing never shows up here twice; the keys an
// input method takes (key "Process", code 229) stop before noVNC, which would send their scan
// codes, and are left to the input method. Chrome and Edge have EditContext; elsewhere nothing
// changes. A phone types through its own field (typing/), so on a touch screen nothing changes
// either: a canvas with text in it would open the phone's keyboard at every tap on the picture.
import { $ } from "../lib/dom.js";
import { touchScreen } from "../touch/coarse.js";
import { keysymOf } from "../typing/keysym-of.js";
import { pressKey } from "../typing/modifiers.js";

export function sendTypedText(currentRfb) {
  if (!("EditContext" in window) || touchScreen()) return;
  const screen = $("screen");
  screen.addEventListener("keydown", (event) => {
    if (event.isComposing || event.keyCode === 229) event.stopPropagation();
  }, true);
  // Each screen is a new canvas, which noVNC puts in the screen box.
  new MutationObserver(() => {
    for (const canvas of screen.querySelectorAll("canvas")) canvas.editContext ??= textTo(currentRfb);
  }).observe(screen, { childList: true, subtree: true });
}

function textTo(currentRfb) {
  const context = new EditContext();
  let composing = false;
  const send = () => {
    const { text } = context;
    if (!text) return;
    context.updateText(0, text.length, "");
    context.updateSelection(0, 0);
    for (const char of text) pressKey(currentRfb(), keysymOf(char));
  };
  // A composition sends nothing until it ends: the text in it still changes until then.
  context.addEventListener("compositionstart", () => (composing = true));
  context.addEventListener("compositionend", () => {
    composing = false;
    send();
  });
  context.addEventListener("textupdate", () => composing || send());
  return context;
}
