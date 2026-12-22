// How much of the event log is kept (events/trim.ts): each device's last entries, and the last of all.
import { env, runInDurableObject } from "cloudflare:test";
import { beforeEach, expect, it } from "vitest";
import { EventLog } from "../src/events/log";
import { COUNT_EVERY, DEVICE_ROWS, KEEP_ROWS } from "../src/events/trim";

/** Runs `test` on the hub's own SQLite. */
const onHub = (test: (sql: SqlStorage) => void) =>
  runInDurableObject(env.HUB.getByName("hub"), (_, state) => test(state.storage.sql));

/** `count` entries of `device`, written past the log so none of them is trimmed yet. */
const fill = (sql: SqlStorage, device: string, count: number) =>
  sql.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < ?) " +
    "INSERT INTO events (at, device, type) SELECT ?, ?, 'filled' FROM n", count, Date.now(), device).toArray();

const rowsOf = (sql: SqlStorage, device: string) =>
  sql.exec<{ n: number }>("SELECT count(*) AS n FROM events WHERE device = ?", device).one().n;

/** Records entries of `device` until the limits were counted once. */
function recordUntilCounted(sql: SqlStorage, device: string): void {
  const log = new EventLog(sql, () => undefined);
  let last = 0;
  log.onRecord = (entry) => { last = entry.id; };
  do log.record({ device, type: "connected" }); while (last % COUNT_EVERY !== 0);
}

beforeEach(() => onHub((sql) => { sql.exec("DELETE FROM events"); }));

it("a busy device pushes out only its own oldest entries", () => onHub((sql) => {
  fill(sql, "pc-calm", 3);
  fill(sql, "", 2);
  fill(sql, "pc-busy", DEVICE_ROWS + 500);
  const newest = sql.exec<{ id: number }>("SELECT max(id) AS id FROM events").one().id;
  recordUntilCounted(sql, "pc-busy");
  expect(rowsOf(sql, "pc-busy")).toBe(DEVICE_ROWS);
  expect(sql.exec("SELECT 1 FROM events WHERE id = ?", newest).toArray()).toHaveLength(1);
  expect(rowsOf(sql, "pc-calm")).toBe(3);
  expect(rowsOf(sql, "")).toBe(2);
}));

it("the oldest entries go once all devices together pass the whole log's limit", () => onHub((sql) => {
  const devices = KEEP_ROWS / DEVICE_ROWS + 1;
  for (let n = 0; n < devices; n++) fill(sql, `pc-${n}`, DEVICE_ROWS);
  recordUntilCounted(sql, "pc-last");
  expect(sql.exec<{ n: number }>("SELECT count(*) AS n FROM events").one().n).toBe(KEEP_ROWS);
  expect(rowsOf(sql, "pc-0")).toBeLessThan(DEVICE_ROWS);
  expect(rowsOf(sql, `pc-${devices - 1}`)).toBe(DEVICE_ROWS);
}));

it("an entry older than 90 days goes with the next one, found by the index on time", () => onHub((sql) => {
  fill(sql, "pc-old", 2);
  sql.exec("UPDATE events SET at = ? WHERE id = (SELECT min(id) FROM events)", Date.now() - 91 * 24 * 60 * 60 * 1000);
  new EventLog(sql, () => undefined).record({ device: "pc-new", type: "connected" });
  expect(rowsOf(sql, "pc-old")).toBe(1);
  const plan = sql.exec<{ detail: string }>("EXPLAIN QUERY PLAN DELETE FROM events WHERE at < 1").toArray();
  expect(plan.map((step) => step.detail).join()).toContain("USING INDEX events_at");
}));
