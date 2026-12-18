import assert from "node:assert/strict";
import test from "node:test";
import { FakePc } from "../sftp/fake-pc.test.js";
import { pool } from "./pool.js";
import { groupsOf, shareOf } from "./groups.js";
import { sendAll } from "./send-all.js";

const blob = (text) => new Blob([text]);
const text = (node) => new TextDecoder().decode(node.data);

async function connected() {
  const pc = new FakePc();
  await pc.client.init();
  pc.files.set("/C:", { dir: true });
  return pc;
}

test("a dropped folder arrives whole: its folders, empty ones too, then its files", async () => {
  const pc = await connected();
  pc.files.set("/C:/drop", { dir: true }); // already there: kept
  const progress = [];
  await sendAll(pc.client, "/C:", {
    items: [{ file: blob("one"), path: "drop/a/1.txt" }, { file: blob("two!"), path: "drop/2.txt" }, { file: blob(""), path: "top.txt" }],
    folders: ["drop/empty/inner"],
  }, { onProgress: (bytes) => progress.push(bytes) });
  assert.deepEqual([...pc.files.keys()].filter((path) => path.startsWith("/C:/")).sort(), [
    "/C:/drop", "/C:/drop/2.txt", "/C:/drop/a", "/C:/drop/a/1.txt", "/C:/drop/empty", "/C:/drop/empty/inner", "/C:/top.txt",
  ]);
  assert.equal(text(pc.files.get("/C:/drop/a/1.txt")), "one");
  assert.equal(text(pc.files.get("/C:/drop/2.txt")), "two!");
  assert.equal(progress.at(-1), 7);
});

test("a file where a folder should be is not taken for the folder", async () => {
  const pc = await connected();
  pc.files.set("/C:/a", { data: new Uint8Array(1) });
  await assert.rejects(sendAll(pc.client, "/C:", { items: [{ file: blob("x"), path: "a/b.txt" }] }));
  assert.equal(pc.files.has("/C:/a/b.txt"), false);
});

test("a cancelled upload starts nothing more", async () => {
  const pc = await connected();
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(sendAll(pc.client, "/C:", { items: [{ file: blob("x"), path: "f/x.txt" }] }, { signal: stop.signal }));
  assert.equal([...pc.files.keys()].some((path) => path.startsWith("/C:/")), false);
});

test("a pool runs a few at a time and stops starting at the first failure", async () => {
  let running = 0, most = 0;
  const started = [];
  const work = async (n) => {
    started.push(n);
    most = Math.max(most, ++running);
    await new Promise((resolve) => setTimeout(resolve, 5));
    running--;
    if (n === 3) throw new Error("three");
  };
  await assert.rejects(pool([1, 2, 3, 4, 5, 6, 7, 8], 3, work), /three/);
  assert.equal(most, 3);
  assert.ok(started.length < 8);
});

test("what was picked splits into one upload per name it puts in the folder", () => {
  const found = {
    items: [{ file: blob("12"), path: "drop/a/1.txt" }, { file: blob("345"), path: "top.txt" }, { file: blob("6"), path: "drop/2.txt" }],
    folders: ["drop/empty", "only"],
  };
  const groups = groupsOf(found);
  assert.deepEqual(groups.map(({ name, total }) => [name, total]), [["drop", 3], ["top.txt", 3], ["only", 0]]);
  assert.deepEqual(groups[0].found.items.map(({ path }) => path), ["drop/a/1.txt", "drop/2.txt"]);
  assert.deepEqual(groups[0].found.folders, ["drop/empty"]);
  assert.deepEqual(groups[2].found, { items: [], folders: ["only"] });
  assert.deepEqual([1, 2, 3, 4, 9].map((count) => shareOf(4, count)), [4, 2, 2, 1, 1]);
});

test("a group's own share of files at once is kept", async () => {
  const pc = await connected();
  const items = Array.from({ length: 5 }, (_, i) => ({ file: blob(`${i}`), path: `f${i}.txt` }));
  await sendAll(pc.client, "/C:", { items }, { atOnce: 1 });
  assert.equal([...pc.files.keys()].filter((path) => path.startsWith("/C:/f")).length, 5);
});
