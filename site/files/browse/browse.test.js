import assert from "node:assert/strict";
import test from "node:test";
import { child, crumbs, driveOf, driveRoot, foldersOf } from "./path.js";
import { sorted } from "./sort.js";

test("a drive's root keeps its slash and a path goes down from it", () => {
  assert.equal(driveRoot("C:"), "/C:/");
  assert.equal(child("/C:/", "Users"), "/C:/Users");
  assert.equal(child("/C:/Users", "pc-1"), "/C:/Users/pc-1");
  assert.equal(driveOf("/D:/a/b"), "D:");
});

test("the way to a folder starts at its drive's root", () => {
  assert.deepEqual(crumbs("/C:/"), [{ name: "C:", path: "/C:/" }]);
  assert.deepEqual(crumbs("/C:/Users/pc-1"), [
    { name: "C:", path: "/C:/" },
    { name: "Users", path: "/C:/Users" },
    { name: "pc-1", path: "/C:/Users/pc-1" },
  ]);
});

test("a relative path's folders come each after the one it is in", () => {
  assert.deepEqual(foldersOf("a.txt"), []);
  assert.deepEqual(foldersOf("a/b/c.txt"), ["a", "a/b"]);
});

const entries = [
  { name: "file 10.txt", size: 5, mtime: 3 },
  { name: "Zeta", dir: true, size: 0, mtime: 1 },
  { name: "file 2.txt", size: 50, mtime: 1 },
  { name: "alpha", dir: true, size: 0, mtime: 2 },
  { name: "B.txt", size: 5, mtime: 2 },
];
const names = (list) => list.map((entry) => entry.name);

test("folders come first, names as people read them and without case", () => {
  assert.deepEqual(names(sorted(entries, { by: "name" }, "en")), ["alpha", "Zeta", "B.txt", "file 2.txt", "file 10.txt"]);
  assert.deepEqual(names(sorted(entries, { by: "name", descending: true }, "en")),
    ["Zeta", "alpha", "file 10.txt", "file 2.txt", "B.txt"]);
});

test("by size or date, with the name between entries alike", () => {
  assert.deepEqual(names(sorted(entries, { by: "size" }, "en")), ["alpha", "Zeta", "B.txt", "file 10.txt", "file 2.txt"]);
  assert.deepEqual(names(sorted(entries, { by: "date", descending: true }, "en")),
    ["alpha", "Zeta", "file 10.txt", "B.txt", "file 2.txt"]);
});
