import assert from "node:assert/strict";
import { test } from "node:test";
import { CONFIRM_FIRST, RpcError, rpcClient } from "./client.js";
import { lineReader } from "./lines.js";

const bytes = (text) => new TextEncoder().encode(text);

test("a line split across messages, and two lines in one, each come whole", () => {
  const lines = [];
  const read = lineReader((line) => lines.push(line));
  read(bytes('{"a":'));
  read(bytes('1}\n{"b":2}\n{"c"'));
  read(':3}\n');
  assert.deepEqual(lines, ['{"a":1}', '{"b":2}', '{"c":3}']);
});

test("a Hebrew character cut between two messages comes whole", () => {
  const lines = [];
  const read = lineReader((line) => lines.push(line));
  const all = bytes("שלום\n");
  read(all.slice(0, 3));
  read(all.slice(3));
  assert.deepEqual(lines, ["שלום"]);
});

test("each call is one line with its own id, and gets the answer with that id", async () => {
  const sent = [];
  const rpc = rpcClient((line) => sent.push(line));
  const info = rpc.call("info");
  const message = rpc.call("message", { text: "hi", seconds: 5 });
  assert.ok(sent.every((line) => line.endsWith("\n") && !line.slice(0, -1).includes("\n")));
  const [first, second] = sent.map((line) => JSON.parse(line));
  assert.deepEqual(first, { jsonrpc: "2.0", id: 1, method: "info" });
  assert.deepEqual(second, { jsonrpc: "2.0", id: 2, method: "message", params: { text: "hi", seconds: 5 } });
  // Answered in the other order, in one message.
  rpc.receive(bytes('{"jsonrpc":"2.0","id":2,"result":{"answer":"sent"}}\n{"jsonrpc":"2.0","id":1,"result":{"computer":"pc-1"}}\n'));
  assert.deepEqual(await message, { answer: "sent" });
  assert.deepEqual(await info, { computer: "pc-1" });
});

test("an error answer rejects with its code, message and data", async () => {
  const rpc = rpcClient(() => {});
  const power = rpc.call("power", { action: "restart" });
  const plan = { action: "restart", user: "PC-1\\someone", seconds: 5 };
  rpc.receive(`${JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: 1, message: "confirm first", data: plan } })}\n`);
  await assert.rejects(power, (error) => {
    assert.ok(error instanceof RpcError);
    assert.equal(error.code, CONFIRM_FIRST);
    assert.equal(error.message, "confirm first");
    assert.deepEqual(error.data, plan);
    return true;
  });
});

test("an answer to no call is ignored", async () => {
  const rpc = rpcClient(() => {});
  const info = rpc.call("info");
  rpc.receive('{"jsonrpc":"2.0","id":7,"result":1}\n{"jsonrpc":"2.0","id":1,"result":2}\n');
  assert.equal(await info, 2);
});

test("an ended channel fails the calls still waiting and any made later", async () => {
  const rpc = rpcClient(() => {});
  const info = rpc.call("info");
  const closed = new Error("closed");
  rpc.end(closed);
  await assert.rejects(info, closed);
  await assert.rejects(rpc.call("info"), closed);
});

test("a call that cannot be sent fails at once", async () => {
  const rpc = rpcClient(() => {
    throw new Error("not open");
  });
  await assert.rejects(rpc.call("info"), /not open/);
});
