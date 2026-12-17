// An entry's "more" button opens a sheet with what can be done to it: download a file, rename
// it, or delete it.
import { $ } from "../../lib/dom.js";
import { sheetAction } from "../../lib/sheet-action.js";
import { getFile } from "../transfer/get.js";
import { remove, rename } from "./edit.js";

const DOWNLOAD = ["files.menu.download", getFile];
const RENAME = ["files.menu.rename", rename];
const DELETE = ["files.menu.delete", remove, "danger"];

/** `here` is the view's session; `entry` one of the entries on show. */
export function openItemMenu(here, entry) {
  $("files-menu-title").textContent = entry.name;
  const actions = entry.dir ? [RENAME, DELETE] : [DOWNLOAD, RENAME, DELETE];
  // Each shows its own failures; what is left is a fault of the page, for the console.
  const button = ([label, act, kind]) =>
    sheetAction($("files-menu"), label, () => act(here, entry).catch(console.error), kind);
  $("files-menu-actions").replaceChildren(...actions.map(button));
  $("files-menu").showModal();
}
