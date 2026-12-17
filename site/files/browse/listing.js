// A folder's entries as table rows, in the order picked in the table's head: a column's button
// sorts by it, and again the other way (aria-sort says which). A folder's name opens it, a
// file's downloads it, and each row's "more" button offers the rest (edit/item-menu.js).
import { i18next } from "../../i18n/i18next.js";
import { setLabel } from "../../i18n/text.js";
import { $ } from "../../lib/dom.js";
import { date, size } from "./format.js";
import { sorted } from "./sort.js";

const order = { by: "name", descending: false };
let shown = [];
let handlers = null;

function row(entry) {
  const item = $("files-row").content.firstElementChild.cloneNode(true);
  const open = item.querySelector(".entry");
  open.querySelector("use").setAttribute("href", entry.dir ? "#i-folder" : "#i-file");
  open.querySelector(".name").textContent = entry.name;
  open.onclick = () => handlers.onOpen(entry);
  item.classList.toggle("dir", entry.dir);
  item.querySelector(".size").textContent = entry.dir ? "" : size(entry.size);
  item.querySelector(".date").textContent = entry.mtime ? date(entry.mtime) : "";
  const more = item.querySelector(".more");
  setLabel(more, "files.actionsFor", { name: entry.name });
  more.onclick = () => handlers.onMenu(entry);
  return item;
}

function showOrder() {
  for (const head of $("files-table").querySelectorAll("th[data-sort]")) {
    const on = head.dataset.sort === order.by;
    if (on) head.setAttribute("aria-sort", order.descending ? "descending" : "ascending");
    else head.removeAttribute("aria-sort");
  }
}

/** Shows `entries` ({name, size, mtime, dir}) in the order picked. A row that had the focus
 *  passes it to the first row, so the keyboard stays in the table. */
export function showEntries(entries) {
  shown = entries;
  const body = $("files-entries");
  const focused = body.contains(document.activeElement);
  body.replaceChildren(...sorted(entries, order, i18next.resolvedLanguage).map(row));
  if (focused) body.querySelector(".entry")?.focus();
}

/** `onOpen(entry)` for an entry's name, `onMenu(entry)` for its "more" button. */
export function setupListing(onOpen, onMenu) {
  handlers = { onOpen, onMenu };
  for (const head of $("files-table").querySelectorAll("th[data-sort]")) {
    head.querySelector("button").onclick = () => {
      order.descending = order.by === head.dataset.sort && !order.descending;
      order.by = head.dataset.sort;
      showOrder();
      showEntries(shown);
    };
  }
  showOrder();
}
