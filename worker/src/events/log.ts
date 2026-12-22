// The hub's event log, in its own SQLite: what happened to each device and who did it. Kept for
// KEEP_DAYS, and at most KEEP_ROWS rows, so a device that reports a lot cannot fill the hub.
// Each new entry also goes to `onRecord` (the site's open pages, watch/).

const DAY_MS = 24 * 60 * 60 * 1000;
export const KEEP_DAYS = 90;
const KEEP_ROWS = 100_000;
export const MAX_LIST = 200;
const DEFAULT_LIST = 100;

/** `actor`: the site's person (their email), "mcp" (the client token's holder), or null (the device
 *  itself); `name`: the device's name at the time; `detail`: what the type adds. */
export type LogEntry = {
  device: string; type: string; actor?: string | null; name?: string | null;
  session?: string | null; detail?: object | null;
};
type Row = { id: number; at: number; device: string; name: string | null; type: string;
  actor: string | null; session: string | null; detail: string | null };

/** An entry as GET /api/events lists it. */
const shown = (row: Row) => ({ ...row, at: new Date(row.at).toISOString(), detail: row.detail && JSON.parse(row.detail) });
export type ShownEntry = ReturnType<typeof shown>;

export class EventLog {
  onRecord: (entry: ShownEntry) => void = () => {};

  constructor(private sql: SqlStorage, private nameOf: (device: string) => string | undefined) {
    sql.exec("CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, " +
      "device TEXT NOT NULL, name TEXT, type TEXT NOT NULL, actor TEXT, session TEXT, detail TEXT)");
    sql.exec("CREATE INDEX IF NOT EXISTS events_at ON events (at)");
    sql.exec("CREATE INDEX IF NOT EXISTS events_device ON events (device, id)");
    sql.exec("CREATE INDEX IF NOT EXISTS events_session ON events (session)");
  }

  record(entry: LogEntry): void {
    const now = Date.now();
    // An entry of no device (device "") has no name to look up: only the one it was given.
    const name = entry.name ?? (entry.device ? this.nameOf(entry.device) ?? this.lastName(entry.device) : null);
    const row = this.sql.exec<Row>("INSERT INTO events (at, device, name, type, actor, session, detail) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *", now, entry.device, name, entry.type, entry.actor ?? null,
      entry.session ?? null, entry.detail ? JSON.stringify(entry.detail) : null).one();
    this.sql.exec("DELETE FROM events WHERE at < ? OR id <= ?", now - KEEP_DAYS * DAY_MS, row.id - KEEP_ROWS);
    this.onRecord(shown(row));
  }

  /** Newest first: all devices', or `device`'s; only entries before the entry `before`. */
  list(device: string | null, before: number | null, limit = DEFAULT_LIST): ShownEntry[] {
    return this.sql.exec<Row>("SELECT * FROM events WHERE (?1 IS NULL OR device = ?1) AND (?2 IS NULL OR id < ?2) " +
      "ORDER BY id DESC LIMIT ?3", device, before, Math.min(limit, MAX_LIST)).toArray().map(shown);
  }

  /** The first entry of `type` with this session, if one was recorded. */
  ofSession(session: string, type: string): ShownEntry | undefined {
    const row = this.sql.exec<Row>("SELECT * FROM events WHERE session = ? AND type = ? ORDER BY id LIMIT 1",
      session, type).toArray()[0];
    return row && shown(row);
  }

  /** The name a device had in its latest entry: a device off the list still has one. */
  private lastName(device: string): string | null {
    const row = this.sql.exec<{ name: string }>("SELECT name FROM events WHERE device = ? AND name IS NOT NULL " +
      "ORDER BY id DESC LIMIT 1", device).toArray()[0];
    return row?.name ?? null;
  }
}
