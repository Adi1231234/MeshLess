// How much of the event log is kept: KEEP_DAYS, the last DEVICE_ROWS entries of each device, so a
// busy PC pushes out only its own, and the last KEEP_ROWS of all, so the log cannot fill the hub.
// The entries of no device (device "", PCs asking to join) share one limit, as one device's do.

const DAY_MS = 24 * 60 * 60 * 1000;
const KEEP_DAYS = 90;
export const DEVICE_ROWS = 20_000;
export const KEEP_ROWS = 100_000;
/** Counting reads the log's indexes whole, so it is done once in this many entries: until then a
 *  limit may be passed by as many. */
export const COUNT_EVERY = 1_000;

/** Removes what is past the limits, once the entry `added` is in. */
export function trim(sql: SqlStorage, added: { id: number; at: number }): void {
  sql.exec("DELETE FROM events WHERE at < ?", added.at - KEEP_DAYS * DAY_MS);
  if (added.id % COUNT_EVERY !== 0) return;
  sql.exec("DELETE FROM events WHERE id IN (SELECT id FROM (SELECT id, " +
    "row_number() OVER (PARTITION BY device ORDER BY id DESC) AS place FROM events) WHERE place > ?)", DEVICE_ROWS);
  // By count, not by id: ids go on growing past the entries removed above.
  sql.exec("DELETE FROM events WHERE id <= (SELECT id FROM events ORDER BY id DESC LIMIT 1 OFFSET ?)", KEEP_ROWS);
}
