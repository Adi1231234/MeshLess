// Uploads what was picked or dropped (pick.js) into the folder on show, one transfer of the panel
// for each name it puts there (groups.js), a few together. Names the folder holds already are
// asked about once, all together: a file there is replaced, a folder there gets what is uploaded
// into it. Each name shows in the folder as soon as it is there, and at the end what arrived is
// selected, unless the person selected something meanwhile.
import { ask } from "../../manage/ask.js";
import { child } from "../browse/path.js";
import { takenBy } from "../edit/names.js";
import { selectionKept } from "../select/grid.js";
import { groupsOf, shareOf } from "./groups.js";
import { pool } from "./pool.js";
import { FILES_AT_ONCE, sendAll } from "./send-all.js";
import { queue } from "./transfers.js";

function replaceAsked(taken) {
  const [first] = taken;
  return ask({
    title: ["files.replace.title", { count: taken.length, name: first.name }],
    text: [taken.some((entry) => entry.dir) ? "files.replace.folders" : "files.replace.files"],
    confirm: ["files.replace.confirm"], danger: true, action: async () => {},
  });
}

/** `here` is the view's session ({client, folder, entries, upsert, selectIn}); `picked` resolves
 *  with {items: [{file, path}], folders}. */
export async function putPicked(here, picked) {
  const groups = groupsOf(await picked);
  if (!groups.length) return;
  const taken = takenBy(groups.map(({ name }) => name), here.entries);
  if (taken.length && !(await replaceAsked(taken))) return;
  const { client, folder } = here;
  const atOnce = shareOf(FILES_AT_ONCE, groups.length);
  const untouched = selectionKept();
  const arrived = [];
  const jobs = groups.map((group) => {
    const icon = group.found.items.some(({ path }) => path === group.name) ? "upload" : "folder-up";
    return { group, job: queue(["files.transfer.upload", { name: group.name }], group.total, icon) };
  });
  await pool(jobs, FILES_AT_ONCE, async ({ group, job }) => {
    const sent = await job.run((signal, onProgress) => sendAll(client, folder, group.found, { signal, onProgress, atOnce }));
    // A folder cut short is there too, with what did arrive.
    const entry = await client.stat(child(folder, group.name)).catch(() => null);
    if (!entry) return;
    here.upsert(folder, { ...entry, name: group.name });
    if (sent) arrived.push(group.name);
  });
  if (untouched()) here.selectIn(folder, arrived);
}
