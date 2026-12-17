// Reads a file from the PC with many reads in flight, handing its bytes on in order, so a large
// file goes straight to where it is saved and is never held whole here. It reads on until the
// file ends, so the size known beforehand only decides how many reads start at once.
import { READ_ONLY } from "./client.js";

const CHUNK = 32 * 1024; // the most pkg/sftp answers in one read
const IN_FLIGHT = 32; // 1 MB asked for ahead, enough to keep a fast path busy

const quiet = (promise) => (promise.catch(() => {}), promise);

// One range, read whole unless the file ends in it (a read may answer less than it was asked).
async function readRange(client, handle, offset, length) {
  const parts = [];
  while (length > 0) {
    const data = await client.read(handle, offset, length);
    if (!data?.length) break;
    parts.push(data);
    offset += data.length;
    length -= data.length;
  }
  return parts;
}

/** Copies `path` (about `size` bytes) into `write(bytes)`, which may be async; resolves with
 *  the bytes copied. `onProgress(bytes)` follows it; `signal` stops it. */
export async function download(client, path, size, write, { signal, onProgress } = {}) {
  signal?.throwIfAborted();
  const handle = await client.open(path, READ_ONLY);
  const pending = [];
  let next = 0;
  const ask = () => {
    pending.push(quiet(readRange(client, handle, next, CHUNK)));
    next += CHUNK;
  };
  try {
    while (pending.length < IN_FLIGHT && next <= size) ask();
    let copied = 0;
    while (pending.length) {
      const parts = await pending.shift();
      signal?.throwIfAborted();
      let got = 0;
      for (const part of parts) {
        await write(part);
        got += part.length;
      }
      copied += got;
      onProgress?.(copied);
      if (got < CHUNK) return copied; // the end of the file
      ask();
    }
    return copied;
  } finally {
    await client.close(handle).catch(() => {});
  }
}
