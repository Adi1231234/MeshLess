// CI runs it: node --test "site/**/*.test.js".
import assert from "node:assert/strict";
import { test } from "node:test";
import { SftpError } from "./client.js";
import { FakePc } from "./fake-pc.test.js";

async function connected() {
  const pc = new FakePc();
  assert.equal(await pc.client.init(), 3);
  pc.files.set("/C:", { dir: true });
  pc.files.set("/C:/a.txt", { data: new Uint8Array([1, 2, 3]) });
  pc.files.set("/C:/Users", { dir: true });
  return pc;
}

test("a folder lists its entries with size, time and kind, without . and ..", async () => {
  const { client } = await connected();
  const entries = await client.list("/C:");
  assert.deepEqual(entries.sort((a, b) => a.name.localeCompare(b.name)), [
    { name: "a.txt", size: 3, dir: false, mtime: 1_700_000_000_000 },
    { name: "Users", size: 0, dir: true, mtime: 1_700_000_000_000 },
  ]);
});

test("answers in another order still reach the request they answer", async () => {
  const { client } = await connected();
  const [a, users, missing] = await Promise.allSettled([client.stat("/C:/a.txt"), client.stat("/C:/Users"), client.stat("/C:/no")]);
  assert.equal(a.value.size, 3);
  assert.equal(users.value.dir, true);
  assert.ok(missing.reason instanceof SftpError);
  assert.equal(missing.reason.code, 2);
});

test("make a folder, rename, replace and delete", async () => {
  const pc = await connected();
  const { client } = pc;
  await client.mkdir("/C:/new");
  await assert.rejects(client.mkdir("/C:/new"), SftpError);
  await client.rename("/C:/new", "/C:/old");
  pc.files.set("/C:/b.txt", { data: new Uint8Array([9]) });
  await assert.rejects(client.rename("/C:/b.txt", "/C:/a.txt"), SftpError, "a plain rename does not overwrite");
  await client.replace("/C:/b.txt", "/C:/a.txt");
  assert.deepEqual([...pc.files.get("/C:/a.txt").data], [9]);
  await client.remove("/C:/a.txt");
  await client.rmdir("/C:/old");
  assert.deepEqual([...pc.files.keys()], ["/", "/C:", "/C:/Users"]);
});

test("a path names itself as the PC resolves it", async () => {
  const { client } = await connected();
  assert.equal(await client.realpath("/C:/Users"), "/C:/Users");
});

test("when the channel ends, waiting and later requests fail with its reason", async () => {
  const pc = new FakePc();
  await pc.client.init();
  const waiting = pc.client.stat("/");
  pc.client.end(new Error("gone"));
  await assert.rejects(waiting, /gone/);
  await assert.rejects(pc.client.list("/"), /gone/);
});
