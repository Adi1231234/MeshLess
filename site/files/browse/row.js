// One entry of the folder as a row of the table: its kind's icon, its name in its own direction
// (a Hebrew name reads right to left in an English page), its size and when it was changed, each
// reading its own way (format.js), so "1.5 MB" never reads "MB 1.5".
import { setLabel } from "../../i18n/text.js";
import { $ } from "../../lib/dom.js";
import { date, size } from "./format.js";
import { kindOf } from "./kind.js";

const fill = (cell, text) => (cell.querySelector("span").textContent = text);

/** The row of `entry` ({name, size, mtime, dir}), its name in `row.dataset.name`. */
export function rowOf(entry) {
  const row = $("files-row").content.firstElementChild.cloneNode(true);
  const kind = kindOf(entry);
  row.dataset.name = entry.name;
  row.dataset.kind = kind;
  row.querySelector(".kind use").setAttribute("href", `#i-${kind}`);
  const name = row.querySelector(".entry span");
  name.textContent = entry.name;
  name.title = entry.name; // the whole of a name cut short
  fill(row.querySelector(".size"), entry.dir ? "" : size(entry.size));
  fill(row.querySelector(".date"), entry.mtime ? date(entry.mtime) : "");
  setLabel(row.querySelector(".check input"), "files.select.one", { name: entry.name });
  setLabel(row.querySelector(".more button"), "files.actionsFor", { name: entry.name });
  return row;
}
