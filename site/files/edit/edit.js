// Changes to the folder on show, each asked in the page's one dialog (manage/ask.js), which stays
// open with the reason if the PC refuses: a new folder, a new name, or a deletion. `here` is the
// view's session ({client, folder, entries, reload}); the folder is listed again after each.
import { TextError } from "../../i18n/text.js";
import { ask } from "../../manage/ask.js";
import { child } from "../browse/path.js";
import { explainFiles } from "../explain.js";
import { nameProblem, sameName } from "./names.js";
import { removeTree } from "./remove-tree.js";

const NAME = { label: ["files.name"], maxLength: 255, explain: explainFiles };

function checked(name, entries, own) {
  const problem = nameProblem(name, entries, own);
  if (problem) throw new TextError(problem);
  return name;
}

const reloadIf = (here) => (done) => done && here.reload();

export const makeFolder = (here) => ask({
  ...NAME, title: ["files.mkdir.title"], value: "", confirm: ["files.mkdir.confirm"],
  action: (name) => here.client.mkdir(child(here.folder, checked(name, here.entries))),
}).then(reloadIf(here));

export const rename = (here, entry) => ask({
  ...NAME, title: ["files.rename.title", { name: entry.name }], value: entry.name, confirm: ["files.rename.confirm"],
  action: async (name) => {
    if (name === entry.name) return;
    const to = child(here.folder, checked(name, here.entries, entry));
    const from = child(here.folder, entry.name);
    // Windows keeps one name in any case: a change of case alone is the same entry renamed in
    // place, which SFTP's own rename refuses as one already there.
    await (sameName(name, entry.name) ? here.client.replace(from, to) : here.client.rename(from, to));
  },
}).then(reloadIf(here));

// A link to a folder is deleted alone, never what it leads to (browse/entries.js).
const deleteText = (entry) =>
  entry.link ? "files.delete.linkText" : entry.dir ? "files.delete.folderText" : "files.delete.fileText";

export const remove = (here, entry) => ask({
  title: [entry.dir && !entry.link ? "files.delete.folderTitle" : "files.delete.fileTitle", { name: entry.name }],
  text: [deleteText(entry)],
  confirm: ["files.delete.confirm"], danger: true, explain: explainFiles,
  action: () => removeTree(here.client, child(here.folder, entry.name), entry.dir && !entry.link),
}).then(reloadIf(here));
