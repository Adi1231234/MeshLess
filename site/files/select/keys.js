// The keys of the list, as Explorer has them: the arrows, Home, End and the page keys move (with
// Shift to select the run, Ctrl to move alone), Space selects, Enter opens, Delete deletes, F2
// renames, Backspace or Alt+Up goes up, Ctrl+A selects all, Esc selects none, and the menu key or
// Shift+F10 opens the menu. Ctrl is Cmd on a Mac.
const PAGE = 10; // rows a page key moves

const MOVES = { ArrowDown: 1, ArrowUp: -1, PageDown: PAGE, PageUp: -PAGE };

/** What a keydown asks for: {command} with `by` (rows) or `to` ("first", "last") for "move", or
 *  null for a key the list leaves alone. */
export function commandOf({ key, shiftKey, altKey, ctrlKey, metaKey }) {
  const ctrl = ctrlKey || metaKey;
  if (altKey) return key === "ArrowUp" ? { command: "up" } : null;
  if (key in MOVES) return { command: "move", by: MOVES[key] };
  if (key === "Home" || key === "End") return { command: "move", to: key === "Home" ? "first" : "last" };
  if (ctrl) return key.toLowerCase() === "a" ? { command: "all" } : key === " " ? { command: "toggle" } : null;
  if (key === "ContextMenu" || (shiftKey && key === "F10")) return { command: "menu" };
  if (shiftKey) return null;
  const plain = { " ": "toggle", Enter: "open", Delete: "delete", F2: "rename", Backspace: "up", Escape: "clear" };
  return plain[key] ? { command: plain[key] } : null;
}
