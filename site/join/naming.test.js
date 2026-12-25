import assert from "node:assert/strict";
import { test } from "node:test";
import { namingLines } from "./naming.js";

const naming = (own) => ({ name: "Desk", id: "desk", generic: false, numbered: false, shared: [], existing: [], ...own });
const keys = (own) => namingLines(naming(own), "WS").lines.map(({ key }) => key);

test("a name that is like no other needs no words and no confirm", () => {
  assert.deepEqual(namingLines(naming(), "WS"), { lines: [], confirm: false });
});

test("an id that is not the name says why, and needs no confirm", () => {
  assert.deepEqual(keys({ numbered: true }), ["join.naming.numbered"]);
  assert.deepEqual(keys({ generic: true, numbered: true }), ["join.naming.generic"]);
  assert.equal(namingLines(naming({ numbered: true }), "WS").confirm, false);
});

test("a PC already here and one that waits are warned of, and confirmed", () => {
  const existing = [{ id: "desk", name: "Desk", same: "name" }, { id: "ws", name: "Old", same: "computer" }];
  const { lines, confirm } = namingLines(naming({ existing, shared: ["ip"] }), "WS");
  assert.equal(confirm, true);
  assert.deepEqual(lines, [
    { key: "join.naming.sameName", values: { id: "desk", name: "Desk", computer: "WS" }, warn: true },
    { key: "join.naming.sameComputer", values: { id: "ws", name: "Old", computer: "WS" }, warn: true },
    { key: "join.shared.ip", warn: true },
  ]);
});
