// CI runs it: node --test "site/**/*.test.js".
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { download } from "./download.js";
import { FakePc } from "./fake-pc.test.js";
import { upload } from "./upload.js";

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const random = (size) => {
  const bytes = new Uint8Array(size);
  for (let at = 0; at < size; at += 65536) crypto.getRandomValues(bytes.subarray(at, at + 65536));
  return bytes;
};

async function connected(options) {
  const pc = new FakePc(options);
  await pc.client.init();
  pc.files.set("/C:", { dir: true });
  return pc;
}

async function fetchBack(client, path, size, options) {
  const parts = [];
  const copied = await download(client, path, size, (part) => parts.push(part.slice()), options);
  const all = Buffer.concat(parts);
  assert.equal(copied, all.length);
  return all;
}

for (const size of [0, 1, 32 * 1024, 32 * 1024 + 1, 3 * 1024 * 1024 + 17]) {
  test(`a file of ${size} bytes goes up and comes back the same`, async () => {
    const pc = await connected();
    const bytes = random(size);
    const progress = [];
    await upload(pc.client, new Blob([bytes]), "/C:/f.bin", { onProgress: (n) => progress.push(n) });
    assert.deepEqual([...pc.files.keys()], ["/", "/C:", "/C:/f.bin"], "no temporary file is left");
    assert.equal(sha(await fetchBack(pc.client, "/C:/f.bin", size)), sha(bytes));
    if (size) assert.equal(progress.at(-1), size);
  });
}

test("a download reads on when the PC answers less than asked, and past a size that grew", async () => {
  const pc = await connected({ readCap: 5000 });
  const bytes = random(200_000);
  pc.files.set("/C:/f.bin", { data: bytes });
  assert.equal(sha(await fetchBack(pc.client, "/C:/f.bin", 1000)), sha(bytes));
});

test("an upload replaces a file that is there only once it is whole", async () => {
  const pc = await connected();
  pc.files.set("/C:/f.bin", { data: new Uint8Array([1]) });
  let seen = null;
  await upload(pc.client, new Blob([random(100_000)]), "/C:/f.bin", {
    onProgress: () => (seen ??= [...pc.files.get("/C:/f.bin").data]),
  });
  assert.deepEqual(seen, [1], "the old file stays while it is written");
  assert.equal(pc.files.get("/C:/f.bin").data.length, 100_000);
});

test("a cancelled upload leaves neither the file nor its temporary one", async () => {
  const pc = await connected();
  const stop = new AbortController();
  const going = upload(pc.client, new Blob([random(2_000_000)]), "/C:/f.bin", {
    signal: stop.signal,
    onProgress: (n) => n > 100_000 && stop.abort(),
  });
  await assert.rejects(going, { name: "AbortError" });
  assert.deepEqual([...pc.files.keys()], ["/", "/C:"]);
});

test("a cancelled download stops asking", async () => {
  const pc = await connected();
  pc.files.set("/C:/f.bin", { data: random(5_000_000) });
  const stop = new AbortController();
  await assert.rejects(fetchBack(pc.client, "/C:/f.bin", 5_000_000, { signal: stop.signal, onProgress: () => stop.abort() }), {
    name: "AbortError",
  });
  const reads = pc.asked.filter((type) => type === 5).length;
  assert.ok(reads < 40, `${reads} reads`);
});

test("a download of a file that is not there fails with the PC's reason", async () => {
  const pc = await connected();
  await assert.rejects(download(pc.client, "/C:/no", 0, () => {}), { code: 2 });
});
