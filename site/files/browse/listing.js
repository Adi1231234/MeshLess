// A folder's entries as the table's rows, in the order picked in the table's head: a column's
// button sorts by it, and again the other way (aria-sort says which). A name starts A to Z, a
// size and a date the largest and newest first, as a computer's file manager does.
import { i18next } from "../../i18n/i18next.js";
import { $ } from "../../lib/dom.js";
import { rowOf } from "./row.js";
import { sorted } from "./sort.js";

const order = { by: "name", descending: false };
let shown = [];
let drawn = () => {};

/** The entries on show, in their order. */
export const shownEntries = () => shown;

/** The entry on show named `name`, and its row. */
export const entryNamed = (name) => shown.find((entry) => entry.name === name);
export const rowNamed = (name) => $("files-entries").querySelector(`tr[data-name="${CSS.escape(name)}"]`);

function showOrder() {
  for (const head of $("files-table").querySelectorAll("th[data-sort]")) {
    const on = head.dataset.sort === order.by;
    if (on) head.setAttribute("aria-sort", order.descending ? "descending" : "ascending");
    else head.removeAttribute("aria-sort");
  }
}

/** Shows `entries` ({name, size, mtime, dir}) in the order picked. */
export function showEntries(entries) {
  const body = $("files-entries");
  const focused = body.contains(document.activeElement); // the rows drawn again, it goes back to one
  shown = sorted(entries, order, i18next.resolvedLanguage);
  body.replaceChildren(...shown.map(rowOf));
  drawn(focused);
}

/** `onDrawn(focused)` after each drawing, so the selection is shown again on the new rows and the
 *  focus, when a row had it, goes back to one. */
export function setupListing(onDrawn) {
  drawn = onDrawn;
  for (const head of $("files-table").querySelectorAll("th[data-sort]")) {
    head.querySelector("button").onclick = () => {
      const by = head.dataset.sort;
      order.descending = order.by === by ? !order.descending : by !== "name";
      order.by = by;
      showOrder();
      showEntries(shown);
    };
  }
  showOrder();
}
