// What can be done to the entries selected, as the menu (menu/menu.js) and the bar of actions
// (toolbar.js) offer it: open one folder, download files, rename one, delete; and to the folder
// on show itself. Each shows its own failures; what is left is a fault of the page, for the console.
import { $ } from "../../lib/dom.js";
import { makeFolder, remove, rename } from "../edit/edit.js";
import { getFiles } from "../transfer/get.js";

const caught = (work) => () => work().catch(console.error);

/** The actions on `entries` ([entry]) of the view's session `here`. */
export function entryItems(here, entries) {
  const [first] = entries;
  const one = entries.length === 1;
  return [
    one && first.dir && { label: ["files.menu.open"], icon: "folder", run: () => here.open(first) },
    entries.every((entry) => !entry.dir) && {
      label: ["files.menu.download"], icon: "download", run: caught(() => getFiles(here, entries)),
    },
    one && { label: ["files.menu.rename"], icon: "pen", run: caught(() => rename(here, first)) },
    { label: ["files.menu.delete"], icon: "trash", danger: true, run: caught(() => remove(here, entries)) },
  ].filter(Boolean);
}

/** The actions on the folder on show. */
export const folderItems = (here) => [
  { label: ["files.upload"], icon: "upload", run: () => $("files-pick").click() },
  { label: ["files.uploadFolder"], icon: "folder-up", run: () => $("files-pick-folder").click() },
  { label: ["files.newFolder"], icon: "folder-plus", run: caught(() => makeFolder(here)) },
  { label: ["files.refresh"], icon: "refresh", run: () => here.reload() },
];
