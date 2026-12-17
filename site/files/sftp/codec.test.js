// CI runs it: node --test "site/**/*.test.js".
import assert from "node:assert/strict";
import { test } from "node:test";
import { Reader, Writer } from "./codec.js";
import { framer } from "./framer.js";

const hex = (bytes) => Buffer.from(bytes).toString("hex");

test("a packet is its length, its type and its fields, big-endian", () => {
  // SSH_FXP_OPEN, id 7, "/C:/a", read, no attributes
  const packet = new Writer(3).u32(7).string("/C:/a").u32(1).noAttrs().bytes();
  assert.equal(hex(packet), "00000016" + "03" + "00000007" + "00000005" + hex(Buffer.from("/C:/a")) + "00000001" + "00000000");
});

test("text goes as UTF-8 and a uint64 as eight bytes", () => {
  const packet = new Writer(5).string("שלום").u64(2 ** 40 + 3).bytes();
  const r = new Reader(packet.subarray(4));
  assert.equal(r.u8(), 5);
  assert.equal(r.string(), "שלום");
  assert.equal(r.u64(), 2 ** 40 + 3);
});

test("attributes give size, modification time and whether it is a folder", () => {
  const w = new Writer(105).u32(0x1 | 0x2 | 0x4 | 0x8 | 0x80000000).u64(1234).u32(0).u32(0).u32(0o040755)
    .u32(10).u32(1_700_000_000).u32(1).string("k").string("v").u32(99);
  const r = new Reader(w.bytes().subarray(4));
  r.u8();
  assert.deepEqual(r.attrs(), { size: 1234, dir: true, mtime: 1_700_000_000_000 });
  assert.equal(r.u32(), 99, "reads exactly the attributes");
  const file = new Reader(new Writer(105).u32(0x4).u32(0o100644).bytes().subarray(4));
  file.u8();
  assert.deepEqual(file.attrs(), { dir: false });
});

test("a packet that ends early fails, not reads past it", () => {
  const r = new Reader(new Uint8Array([0, 0, 0, 9, 1]));
  assert.throws(() => r.string(), /too short/);
});

test("the stream is cut back into packets, whatever pieces it came in", () => {
  const packets = [new Writer(101).u32(1).bytes(), new Writer(103).string(new Uint8Array(40000)).bytes(), new Writer(2).bytes()];
  const stream = Buffer.concat(packets);
  for (const size of [1, 3, 4, 5, 16384, stream.length]) {
    const got = [];
    const feed = framer((packet) => got.push(hex(packet)));
    for (let at = 0; at < stream.length; at += size) feed(stream.subarray(at, at + size));
    assert.deepEqual(got, packets.map((p) => hex(p.subarray(4))), `pieces of ${size}`);
  }
});

test("a length no SFTP packet has is refused", () => {
  const feed = framer(() => {});
  assert.throws(() => feed(new Uint8Array([0x7f, 0, 0, 0, 1])), /packet of/);
});
