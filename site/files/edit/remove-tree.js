// Deletes a file, or a folder with everything in it: SFTP removes only files and empty folders.
// A link to a folder (a junction) lists as no folder, so the link goes, not what it points to.
import { child } from "../browse/path.js";
import { pool } from "../transfer/pool.js";

const AT_ONCE = 16;

export async function removeTree(client, path, dir) {
  if (!dir) return client.remove(path);
  const entries = await client.list(path);
  await pool(entries, AT_ONCE, (entry) => removeTree(client, child(path, entry.name), entry.dir));
  await client.rmdir(path);
}
