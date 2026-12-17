// Downloads one file of the folder on show to where the person saves it (save.js), as a transfer
// of the panel (transfers.js). Called in the click itself, so the browser may open its picker.
import { child } from "../browse/path.js";
import { download } from "../sftp/download.js";
import { saveTo } from "./save.js";
import { track } from "./transfers.js";

/** `here` is the view's session ({client, folder}); `entry` one of its files. */
export async function getFile(here, entry) {
  const saving = saveTo(entry.name); // first, while the click still counts as one
  const { client } = here;
  const path = child(here.folder, entry.name);
  const to = await saving;
  if (!to) return;
  await track(["files.transfer.download", { name: entry.name }], entry.size, async (signal, onProgress) => {
    try {
      await download(client, path, entry.size, to.write, { signal, onProgress });
    } catch (error) {
      await to.abort();
      throw error;
    }
    await to.close();
  });
}
