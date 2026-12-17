// Uploads what was picked or dropped into a folder on the PC: its folders made first, each after
// the one it is in (one already there is kept), then its files, a few at a time, as the MCP keeps
// many small files in flight (docs/findings.md). Progress is the bytes of all of them together.
import { child, foldersOf } from "../browse/path.js";
import { upload } from "../sftp/upload.js";
import { pool } from "./pool.js";

const FILES_AT_ONCE = 4;

async function makeFolder(client, path) {
  try {
    await client.mkdir(path);
  } catch (error) {
    const there = await client.stat(path).catch(() => null);
    if (!there?.dir) throw error;
  }
}

const under = (folder, relative) => relative.split("/").reduce(child, folder);

/** Uploads `items` ([{file, path}], `path` relative with "/", "a/b.txt") and the empty folders
 *  `folders` (relative paths too) into `folder`. */
export async function sendAll(client, folder, { items, folders = [] }, { signal, onProgress } = {}) {
  const made = new Set([...folders.flatMap((path) => [...foldersOf(path), path]), ...items.flatMap(({ path }) => foldersOf(path))]);
  const depth = (path) => path.split("/").length;
  for (const path of [...made].sort((a, b) => depth(a) - depth(b))) {
    signal?.throwIfAborted();
    await makeFolder(client, under(folder, path));
  }
  const done = new Map(); // each file's bytes so far
  const report = () => onProgress?.([...done.values()].reduce((sum, bytes) => sum + bytes, 0));
  await pool(items, FILES_AT_ONCE, ({ file, path }) => upload(client, file, under(folder, path), {
    signal,
    onProgress: (bytes) => {
      done.set(path, bytes);
      report();
    },
  }));
}
