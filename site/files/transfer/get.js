// Downloads files of the folder on show to where the person saves them (save.js), each a transfer
// of the panel (transfers.js), a few together. Called in the click itself, so the browser may
// open its picker.
import { child } from "../browse/path.js";
import { download } from "../sftp/download.js";
import { pool } from "./pool.js";
import { saveAll } from "./save.js";
import { FILES_AT_ONCE } from "./send-all.js";
import { queue } from "./transfers.js";

/** `here` is the view's session ({client, folder}); `entries` some of its files. */
export async function getFiles(here, entries) {
  const saving = saveAll(entries.map((entry) => entry.name)); // first, while the click still counts as one
  const { client, folder } = here;
  const targets = await saving;
  if (!targets) return;
  const jobs = entries.map((entry, index) => ({
    entry, to: targets[index], job: queue(["files.transfer.download", { name: entry.name }], entry.size, "download"),
  }));
  await pool(jobs, FILES_AT_ONCE, ({ entry, to, job }) => job.run(async (signal, onProgress) => {
    try {
      await download(client, child(folder, entry.name), entry.size, to.write, { signal, onProgress });
    } catch (error) {
      await to.abort();
      throw error;
    }
    await to.close();
  }));
}
