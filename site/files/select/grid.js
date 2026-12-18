// The table as a grid to work in, as a computer's file manager is: a click selects (Ctrl and Shift
// as selection.js has them), a double click or Enter opens, the keys move (keys.js) with one Tab
// stop for the whole table, and a right click or the row's button opens its menu. A finger taps
// a folder open and a file's menu up, and a long press starts selecting; while some are, a tap
// adds or drops one.
import { $ } from "../../lib/dom.js";
import { entryNamed, rowNamed, shownEntries } from "../browse/listing.js";
import { commandOf } from "./keys.js";
import * as pick from "./selection.js";

let state = pick.empty();
let hooks = {};
let finger = false; // the last pointer down was a touch
let changes = 0; // how many times what is selected changed

const order = () => shownEntries().map((entry) => entry.name);

/** The selected entries, in their order on show. */
export const selectedEntries = () => shownEntries().filter((entry) => state.selected.has(entry.name));

function focusOn(name) {
  const row = name && rowNamed(name);
  row?.focus({ preventScroll: true });
  row?.scrollIntoView({ block: "nearest" });
}

/** Shows the selection on the rows (after each drawing: listing.js), and the focus on its row
 *  again when `focused`. */
export function drawSelection(focused = false) {
  state = pick.kept(state, order());
  const stop = state.focus ?? order()[0];
  for (const row of $("files-entries").rows) {
    const on = state.selected.has(row.dataset.name);
    row.setAttribute("aria-selected", on);
    row.querySelector(".check input").checked = on;
    row.tabIndex = row.dataset.name === stop ? 0 : -1;
  }
  const [count, total] = [state.selected.size, order().length];
  Object.assign($("files-all"), { checked: total > 0 && count === total, indeterminate: count > 0 && count < total });
  if (focused) focusOn(stop);
  hooks.onChange(selectedEntries());
}

const same = (one, other) => one.size === other.size && [...one].every((name) => other.has(name));

// The focus goes with the row that is the table's stop whenever it is in the table already, so
// the keys go on from the row that shows it.
function set(next, focus = true) {
  if (!same(next.selected, state.selected)) changes += 1;
  state = next;
  drawSelection();
  if (focus || $("files-entries").contains(document.activeElement)) focusOn(state.focus);
}

/** Tells, when called, whether the selection is still what it is now: what finishes later (an
 *  upload) selects what it made only then, never over what the person selected meanwhile. */
export const selectionKept = () => {
  const now = changes;
  return () => changes === now;
};

/** Only `names` selected, the first the focus's row (and given the focus when `focus`): what was
 *  just made, renamed or uploaded, or the folder just come up from. */
export const selectNames = (names, focus = true) =>
  set({ selected: new Set(names), anchor: names[0] ?? null, focus: names[0] ?? null }, focus);

const clicked = (event) => event.target.closest("#files-entries tr");

function onClick(event) {
  const row = clicked(event);
  if (!row) return event.target.closest("thead, #files-note") || set(pick.empty(), false);
  const name = row.dataset.name;
  if (event.target.closest(".more")) {
    if (!state.selected.has(name)) set(pick.only(name));
    return hooks.menu(row.querySelector(".more button"));
  }
  if (event.target.closest(".check") || (finger && state.selected.size)) return set(pick.toggle(state, name));
  if (finger) {
    const entry = entryNamed(name);
    if (entry.dir) return hooks.open(entry);
    set(pick.only(name));
    return hooks.menu(row);
  }
  const ctrl = event.ctrlKey || event.metaKey;
  if (event.shiftKey) set(pick.extend(state, order(), name, ctrl));
  else set(ctrl ? pick.toggle(state, name) : pick.only(name));
}

function onMenu(event) {
  event.preventDefault();
  const row = clicked(event);
  if (finger) return row && set(pick.toggle(state, row.dataset.name)); // a long press
  if (!row) return set(pick.empty(), false), hooks.menu({ x: event.clientX, y: event.clientY }, true);
  if (!state.selected.has(row.dataset.name)) set(pick.only(row.dataset.name));
  hooks.menu(event.clientX || event.clientY ? { x: event.clientX, y: event.clientY } : row);
}

// Up works anywhere in the view, as in Explorer (an empty folder has no rows), never in a field.
function onUp(event) {
  if (commandOf(event)?.command === "up" && !event.target.closest("input")) event.preventDefault(), hooks.up();
}

function onKey(event) {
  const asked = commandOf(event);
  if (!asked || asked.command === "up" || !clicked(event)) return;
  event.preventDefault();
  const { command, by, to } = asked;
  const names = order();
  const at = names.indexOf(state.focus ?? clicked(event).dataset.name);
  const focus = names[at];
  if (command === "move") {
    const index = to ? (to === "first" ? 0 : names.length - 1) : at + by;
    return set(pick.moveTo(state, names, index, { shift: event.shiftKey, ctrl: event.ctrlKey || event.metaKey }));
  }
  if (command === "all") return set(pick.all(state, names));
  if (command === "toggle") return set(pick.toggle(state, focus));
  if (command === "clear") return set({ ...pick.empty(), focus });
  if (command === "open") return hooks.open(entryNamed(focus));
  if (!state.selected.has(focus)) set(pick.only(focus));
  if (command === "menu") hooks.menu(rowNamed(focus));
  else hooks.act(command); // delete, rename
}

/** Wires the table: `open(entry)`, `menu(at, empty)` (a row, a button or a point; `empty` for the
 *  folder's own menu), `act("delete" | "rename")` on the selection, `up()`, and `onChange(entries)`
 *  each time the selection may have changed. */
export function setupGrid(given) {
  hooks = given;
  const pane = $("files-pane");
  pane.addEventListener("pointerdown", (event) => (finger = event.pointerType === "touch"));
  pane.addEventListener("click", onClick);
  pane.addEventListener("contextmenu", onMenu);
  pane.addEventListener("keydown", onKey);
  $("files").addEventListener("keydown", onUp);
  $("files-entries").addEventListener("dblclick", (event) => {
    const row = clicked(event);
    if (row && !finger && !event.target.closest(".check, .more")) hooks.open(entryNamed(row.dataset.name));
  });
  $("files-entries").addEventListener("focusin", (event) => {
    const row = clicked(event);
    if (row && row.dataset.name !== state.focus) set({ ...state, focus: row.dataset.name }, false);
  });
  $("files-all").onchange = (event) => set(event.target.checked ? pick.all(state, order()) : pick.empty(), false);
  $("files-none").onclick = () => set({ ...pick.empty(), focus: state.focus });
}

/** A new folder: nothing selected. */
export const clearSelection = () => {
  state = pick.empty();
};
