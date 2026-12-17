// Uploads what was picked or dropped (pick.js) into the folder on show, as one transfer of the
// panel (transfers.js). Names the folder holds already are asked about once, all together: a
// file there is replaced, a folder there gets what is uploaded into it.
import { ask } from "../../manage/ask.js";
import { takenBy } from "../edit/names.js";
import { sendAll } from "./send-all.js";
import { track } from "./transfers.js";

const topNames = ({ items, folders }) =>
  [...new Set([...items.map(({ path }) => path), ...folders].map((path) => path.split("/")[0]))];

function replaceAsked(taken) {
  const [first] = taken;
  return ask({
    title: ["files.replace.title", { count: taken.length, name: first.name }],
    text: [taken.some((entry) => entry.dir) ? "files.replace.folders" : "files.replace.files"],
    confirm: ["files.replace.confirm"], danger: true, action: async () => {},
  });
}

/** `here` is the view's session ({client, folder, entries, reload}); `picked` resolves with
 *  {items: [{file, path}], folders}. */
export async function putPicked(here, picked) {
  const found = await picked;
  const names = topNames(found);
  if (!names.length) return;
  const taken = takenBy(names, here.entries);
  if (taken.length && !(await replaceAsked(taken))) return;
  const total = found.items.reduce((sum, { file }) => sum + file.size, 0);
  const what = names.length === 1
    ? ["files.transfer.upload", { name: names[0] }]
    : ["files.transfer.uploadMany", { count: names.length }];
  const { client, folder } = here;
  await track(what, total, (signal, onProgress) => sendAll(client, folder, found, { signal, onProgress }));
  here.reload(folder);
}
