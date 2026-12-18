import assert from "node:assert/strict";
import { test } from "node:test";
import { kindOf } from "./kind.js";

test("an entry's kind is a folder, or its extension's, in any case", () => {
  assert.equal(kindOf({ name: "photos.jpg", dir: true }), "folder");
  assert.equal(kindOf({ name: "IMG_1.JPG" }), "image");
  assert.equal(kindOf({ name: "a.b.tar.gz" }), "archive");
  assert.equal(kindOf({ name: "setup.exe" }), "app");
  assert.equal(kindOf({ name: "report.docx" }), "doc");
});

test("a name with no known extension is a plain file, a leading dot is no extension", () => {
  assert.equal(kindOf({ name: "README" }), "file");
  assert.equal(kindOf({ name: ".gitignore" }), "file");
  assert.equal(kindOf({ name: "data.xyz" }), "file");
  assert.equal(kindOf({ name: "ends." }), "file");
});
