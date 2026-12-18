import assert from "node:assert/strict";
import { test } from "node:test";
import { filesAddress } from "./route.js";

test("a folder's address reads as its path, and reads back as it", () => {
  const address = filesAddress("pc-1", "/C:/Users/a b/x&y+z#1%");
  assert.equal(address, "#files=pc-1&path=/C:/Users/a%20b/x%26y%2Bz%231%25");
  assert.equal(new URLSearchParams(address.slice(1)).get("path"), "/C:/Users/a b/x&y+z#1%");
  assert.equal(filesAddress("pc-1", "/C:/"), "#files=pc-1&path=/C:/");
});
