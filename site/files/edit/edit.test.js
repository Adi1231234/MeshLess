import assert from "node:assert/strict";
import test from "node:test";
import { FakePc } from "../sftp/fake-pc.test.js";
import { freeName, nameProblem, stemOf, takenBy } from "./names.js";
import { removeTree } from "./remove-tree.js";

const entries = [{ name: "Report.txt" }, { name: "Old" }];

test("a name Windows cannot hold is refused before it is sent", () => {
  for (const name of ["a/b", "a\\b", "a:b", "what?", "x*", "<x>", "a|b", '"q"', "tab\t", ".", "..", "end.", "end "]) {
    assert.equal(nameProblem(name, entries), "files.error.badName", name);
  }
  assert.equal(nameProblem("שלום.txt", entries), null);
  assert.equal(nameProblem(".gitignore", entries), null);
});

test("a name already in the folder is refused in any case, but an entry may change its own", () => {
  assert.equal(nameProblem("report.TXT", entries), "files.error.exists");
  assert.equal(nameProblem("report.txt", entries, entries[0]), null);
  assert.deepEqual(takenBy(["old", "new"], entries), [entries[1]]);
});

test("a new folder's name is one the folder does not hold yet", () => {
  assert.equal(freeName("New folder", entries), "New folder");
  const held = [{ name: "new FOLDER" }, { name: "New folder (2)" }];
  assert.equal(freeName("New folder", held), "New folder (3)");
  assert.equal(freeName("report.pdf", [{ name: "Report.pdf" }], false), "report (2).pdf");
});

test("a rename starts with the name selected up to its extension", () => {
  assert.deepEqual(stemOf({ name: "report.final.pdf" }), [0, 12]);
  assert.deepEqual(stemOf({ name: ".gitignore" }), [0, 10]);
  assert.deepEqual(stemOf({ name: "noext" }), [0, 5]);
  assert.deepEqual(stemOf({ name: "v1.2", dir: true }), [0, 4]);
});

test("a folder is deleted with everything in it; a file alone", async () => {
  const pc = new FakePc();
  await pc.client.init();
  const bytes = { data: new Uint8Array(3) };
  for (const path of ["/C:", "/C:/t", "/C:/t/a", "/C:/t/a/b", "/C:/t/e"]) pc.files.set(path, { dir: true });
  for (const path of ["/C:/keep.txt", "/C:/t/x.txt", "/C:/t/a/y.txt", "/C:/t/a/b/z.txt"]) pc.files.set(path, { ...bytes });
  await removeTree(pc.client, "/C:/keep.txt", false);
  assert.equal(pc.files.has("/C:/keep.txt"), false);
  await removeTree(pc.client, "/C:/t", true);
  assert.deepEqual([...pc.files.keys()], ["/", "/C:"]);
});

test("a link to a folder is deleted alone, never what it leads to", async () => {
  const pc = new FakePc();
  await pc.client.init();
  for (const path of ["/C:", "/C:/Users", "/C:/t"]) pc.files.set(path, { dir: true });
  pc.files.set("/C:/Users/keep.txt", { data: new Uint8Array(3) });
  pc.files.set("/C:/Docs", { link: "/C:/Users" });
  pc.files.set("/C:/t/Docs", { link: "/C:/Users" });
  await removeTree(pc.client, "/C:/t", true);
  await removeTree(pc.client, "/C:/Docs", false); // as edit.js passes a followed link
  assert.deepEqual([...pc.files.keys()].sort(), ["/", "/C:", "/C:/Users", "/C:/Users/keep.txt"]);
});
