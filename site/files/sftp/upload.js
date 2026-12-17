// Writes a file to the PC with many writes in flight, as the MCP and `ssh` uploads do: to
// "<target>.<8 hex>.meshless-part" first, renamed over the target only once all of it is there,
// so a cut upload never leaves half a file under the real name (and the temporary one is removed).
import { CREATE_NEW } from "./client.js";

const CHUNK = 32 * 1024; // each write is one channel message, which the PC takes up to 64 KB
const IN_FLIGHT = 32;
const BLOCK = 1024 * 1024; // read from the file a megabyte at a time

const hex8 = () => [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, "0")).join("");

/** The temporary name an upload to `target` writes to. */
export const partName = (target) => `${target}.${hex8()}.meshless-part`;

async function writeAll(client, handle, file, { signal, onProgress }) {
  const writes = new Set();
  let written = 0;
  for (let block = 0; block < file.size; block += BLOCK) {
    const bytes = new Uint8Array(await file.slice(block, block + BLOCK).arrayBuffer());
    for (let at = 0; at < bytes.length; at += CHUNK) {
      signal?.throwIfAborted();
      while (writes.size >= IN_FLIGHT) await Promise.race(writes);
      const data = bytes.subarray(at, at + CHUNK);
      const write = client.write(handle, block + at, data).then(() => {
        writes.delete(write);
        written += data.length;
        onProgress?.(written);
      });
      write.catch(() => {}); // its failure is met by the race or the end, not left unhandled
      writes.add(write);
    }
  }
  await Promise.all(writes);
}

/** Copies `file` (a Blob) to `target` on the PC, replacing what is there. `onProgress(bytes)`
 *  follows it; `signal` stops it. */
export async function upload(client, file, target, { signal, onProgress } = {}) {
  signal?.throwIfAborted();
  const temp = partName(target);
  const handle = await client.open(temp, CREATE_NEW);
  let open = true;
  try {
    await writeAll(client, handle, file, { signal, onProgress });
    open = false;
    await client.close(handle);
    signal?.throwIfAborted();
    await client.replace(temp, target);
  } catch (error) {
    if (open) await client.close(handle).catch(() => {});
    await client.remove(temp).catch(() => {});
    throw error;
  }
}
