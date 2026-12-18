// Changes to the folder on show, each asked in the page's one dialog (manage/ask.js), which stays
// open with the reason if the PC refuses: a new folder, a new name, or a deletion. `here` is the
// view's session ({client, folder, entries, reload}); the folder is listed again after each, with
// what was made or renamed selected.
import { i18next } from "../../i18n/i18next.js";
import { TextError } from "../../i18n/text.js";
import { ask } from "../../manage/ask.js";
import { child } from "../browse/path.js";
import { explainFiles } from "../explain.js";
import { freeName, nameProblem, sameName, stemOf } from "./names.js";
import { removeTree } from "./remove-tree.js";

const NAME = { label: ["files.name"], maxLength: 255, explain: explainFiles };

function checked(name, entries, own) {
  const problem = nameProblem(name, entries, own);
  if (problem) throw new TextError(problem);
  return name;
}

export async function makeFolder(here) {
  let made = null;
  const done = await ask({
    ...NAME, title: ["files.mkdir.title"], value: freeName(i18next.t("files.newFolderName"), here.entries),
    confirm: ["files.mkdir.confirm"],
    action: (name) => here.client.mkdir(child(here.folder, checked((made = name), here.entries))),
  });
  if (done) await here.reload({ select: [made] });
}

export async function rename(here, entry) {
  let named = entry.name;
  const done = await ask({
    ...NAME, title: ["files.rename.title", { name: entry.name }], value: entry.name, select: stemOf(entry),
    confirm: ["files.rename.confirm"],
    action: async (name) => {
      named = name;
      if (name === entry.name) return;
      const to = child(here.folder, checked(name, here.entries, entry));
      const from = child(here.folder, entry.name);
      // Windows keeps one name in any case: a change of case alone is the same entry renamed in
      // place, which SFTP's own rename refuses as one already there.
      await (sameName(name, entry.name) ? here.client.replace(from, to) : here.client.rename(from, to));
    },
  });
  if (done) await here.reload({ select: [named] });
}

// A link to a folder is deleted alone, never what it leads to (browse/entries.js).
const isTree = (entry) => entry.dir && !entry.link;

function question([entry, ...more]) {
  if (more.length) return { title: ["files.delete.manyTitle", { count: more.length + 1 }], text: ["files.delete.manyText"] };
  const text = entry.link ? "files.delete.linkText" : entry.dir ? "files.delete.folderText" : "files.delete.fileText";
  return { title: [isTree(entry) ? "files.delete.folderTitle" : "files.delete.fileTitle", { name: entry.name }], text: [text] };
}

/** Deletes `entries` after one question. One the PC refuses stops the rest and says why; Delete
 *  again goes on with those left, and what did go is gone from the list even if cancelled then. */
export async function remove(here, entries) {
  const gone = new Set();
  await ask({
    ...question(entries), confirm: ["files.delete.confirm"], danger: true, explain: explainFiles,
    action: async () => {
      for (const entry of entries.filter((entry) => !gone.has(entry))) {
        await removeTree(here.client, child(here.folder, entry.name), isTree(entry));
        gone.add(entry);
      }
    },
  });
  if (gone.size) await here.reload();
}
