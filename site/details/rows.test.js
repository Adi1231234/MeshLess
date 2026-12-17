import assert from "node:assert/strict";
import { test } from "node:test";
import { detailRows } from "./rows.js";

const INFO = {
  computer: "PC-1", windows: "Windows 11 Pro 24H2", uptimeSeconds: 3600, user: "PC-1\\clerk",
  cpu: { model: "Example CPU", cores: 8, percent: 12.5 }, memory: { total: 16e9, available: 9e9 },
  disks: [{ path: "C:", type: "NTFS", total: 5e11, free: 2e11 }],
  network: [{ name: "Ethernet", mac: "00:00:5e:00:53:01", addresses: ["192.0.2.10/24", "2001:db8::10/64"] }],
};

const labels = (rows) => rows.map(([label]) => label.key ?? label);

test("every detail is a line, sizes and times as texts that format them", () => {
  const rows = detailRows(INFO, "0.8.11");
  assert.deepEqual(labels(rows), ["details.computer", "details.windows", "details.user", "details.uptime",
    "details.cpu", "details.cores", "details.load", "details.memory", "details.disk", "Ethernet", "details.version"]);
  assert.deepEqual(rows[7][1], { key: "details.freeOf", values: { free: 9e9, total: 16e9 } });
  assert.deepEqual(rows[8][0], { key: "details.disk", values: { path: "C:" } });
  assert.deepEqual(rows[9][1], ["192.0.2.10/24", "2001:db8::10/64", "00:00:5e:00:53:01"]);
  assert.equal(rows[6][1].values.value, 0.125);
});

test("what the PC could not read is left out; no one signed in and no version say so", () => {
  const rows = detailRows({ computer: "PC-1", windows: "", user: "", uptimeSeconds: 0, memory: { total: 0 },
    disks: [], network: [{ name: "Wi-Fi", mac: "", addresses: [] }] });
  assert.deepEqual(labels(rows), ["details.computer", "details.user", "details.version"]);
  assert.equal(rows[1][1].key, "details.nobody");
  assert.equal(rows[2][1].key, "details.unknown");
});
