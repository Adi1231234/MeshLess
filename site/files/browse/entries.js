// A folder's entries as the browser shows them. SFTP lists each entry as itself, so a link or a
// junction (C:\Documents and Settings) tells nothing of what it leads to: each is asked about
// again with stat, which follows it. It stays marked a link, so deleting it deletes only the link
// (edit/edit.js); one that leads nowhere stays as it was listed.
import { child } from "./path.js";

/** [{name, size, mtime, dir, link}] of `folder`. */
export async function entriesOf(client, folder) {
  const entries = await client.list(folder);
  const followed = async (entry) => {
    const target = await client.stat(child(folder, entry.name)).catch(() => null);
    return target ? { ...target, name: entry.name, link: true } : entry;
  };
  return Promise.all(entries.map((entry) => (entry.link ? followed(entry) : entry)));
}
