// Copy and paste in the terminal, as Windows Terminal has them: Ctrl+C copies the selected text
// (and is PowerShell's Ctrl+C when nothing is selected), Ctrl+Shift+C copies; Ctrl+V and
// Ctrl+Shift+V paste this computer's clipboard by the browser's own paste, which asks no
// permission. The bar's Copy and Paste do the same for a mouse or a finger. Cmd+C and Cmd+V on
// a Mac are xterm's own.
import { term } from "./term.js";

async function copy() {
  const text = term.getSelection();
  if (!text) return;
  await navigator.clipboard.writeText(text);
  term.clearSelection();
}

function shortcut(event) {
  if (event.type !== "keydown" || !event.ctrlKey || event.altKey || event.metaKey) return true;
  const key = event.key.toLowerCase();
  if (key === "c" && (event.shiftKey || term.hasSelection())) {
    event.preventDefault();
    copy();
    return false;
  }
  return key !== "v"; // left to the browser, whose paste event xterm takes
}

export function setupTermClipboard(copyButton, pasteButton) {
  term.attachCustomKeyEventHandler(shortcut);
  copyButton.onclick = async () => {
    await copy();
    term.focus();
  };
  // The clipboard read is the one that asks for permission (once in Chrome, a Paste button in
  // Firefox and Safari); refused, nothing is pasted.
  pasteButton.onclick = async () => {
    term.paste(await navigator.clipboard.readText());
    term.focus();
  };
}
