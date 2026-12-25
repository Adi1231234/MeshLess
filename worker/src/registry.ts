// The enrolled devices, in the hub's own SQLite. Each signs in with its own device key (enroll/);
// the hub keeps only the public half.
import type { Kept } from "./restore/copy";

/** "removing": the site asked for MeshLess to be uninstalled from it, not yet done;
 *  "uninstalled": it was uninstalled on the PC itself, at `state_at`. */
type State = "removing" | "uninstalled";
/** `connected_at`: when it last connected; null until it first connects.
 *  `disconnected_at`: when its last connection ended (one that a restart of the hub cut: when the hub
 *  started again; one that went silent: when it was last heard); null when none has.
 *  `version`: the MeshLess version it said it runs when it last connected; null if it did not say.
 *  `public_key`: its device key (enroll/sign.ts), one device's at most; null once uninstalled.
 *  `computer`: its Windows name when it was approved; null when approved before this was kept. */
export type Device = {
  id: string; name: string; state: State | null; state_at: number | null;
  connected_at: number | null; disconnected_at: number | null; version: string | null; public_key: string | null;
  computer: string | null;
};

// Columns added after the table was first made: a hub made before them gets them empty, and each
// device fills them in when it next connects. The rows must stay, so a column is added, never remade.
const ADDED_COLUMNS = {
  connected_at: "INTEGER", version: "TEXT", disconnected_at: "INTEGER", public_key: "TEXT", computer: "TEXT",
};

export class Registry {
  constructor(private sql: SqlStorage) {
    sql.exec("CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, name TEXT NOT NULL, state TEXT, state_at INTEGER)");
    const columns = sql.exec<{ name: string }>("PRAGMA table_info(devices)").toArray().map((c) => c.name);
    for (const [column, type] of Object.entries(ADDED_COLUMNS)) {
      if (!columns.includes(column)) sql.exec(`ALTER TABLE devices ADD COLUMN ${column} ${type}`);
    }
    sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS devices_key ON devices (public_key)");
    // The ids of removed devices, each with the key it had (null: uninstalled before it was removed).
    sql.exec("CREATE TABLE IF NOT EXISTS retired_ids (id TEXT PRIMARY KEY, key TEXT)");
  }

  all(): Device[] {
    return this.sql.exec<Device>("SELECT * FROM devices ORDER BY name").toArray();
  }

  get(id: string): Device | undefined {
    return this.sql.exec<Device>("SELECT * FROM devices WHERE id = ?", id).toArray()[0];
  }

  /** Adds a device that signs in with `key`, under an id no device has. */
  putWithKey(id: string, name: string, key: string, computer: string | null = null): void {
    this.sql.exec("INSERT INTO devices (id, name, public_key, computer) VALUES (?, ?, ?, ?)", id, name, key, computer);
  }

  /** Adds a device as a copy kept it (restore/), under an id and a key no device has. */
  putKept({ id, name, public_key, state, state_at }: Kept): void {
    this.sql.exec("INSERT INTO devices (id, name, public_key, state, state_at) VALUES (?, ?, ?, ?, ?)",
      id, name, public_key, state, state_at);
  }

  byKey(key: string): Device | undefined {
    return this.sql.exec<Device>("SELECT * FROM devices WHERE public_key = ?", key).toArray()[0];
  }

  /** False when there is no such device. */
  rename(id: string, name: string): boolean {
    return this.sql.exec("UPDATE devices SET name = ? WHERE id = ?", name, id).rowsWritten > 0;
  }

  /** Records that it connected now, running `version`. */
  connected(id: string, version: string | null): void {
    this.sql.exec("UPDATE devices SET connected_at = ?, version = ? WHERE id = ?", Date.now(), version, id);
  }

  /** Records that its connection ended at `at`. */
  disconnected(id: string, at = Date.now()): void {
    this.sql.exec("UPDATE devices SET disconnected_at = ? WHERE id = ?", at, id);
  }

  /** Records that it has connected at some point, unless a time is already recorded. */
  hasConnected(id: string): void {
    this.sql.exec("UPDATE devices SET connected_at = ? WHERE id = ? AND connected_at IS NULL", Date.now(), id);
  }

  setState(id: string, state: "removing" | null): void {
    this.sql.exec("UPDATE devices SET state = ?, state_at = ? WHERE id = ?", state, state && Date.now(), id);
  }

  /** Keeps the record, marked with the time, and revokes its key. */
  markUninstalled(id: string): void {
    this.sql.exec("UPDATE devices SET state = 'uninstalled', state_at = ?, public_key = NULL WHERE id = ?", Date.now(), id);
  }

  /** False when there is no such device. Its id stays its own key's (isRetired). */
  delete(id: string): boolean {
    this.sql.exec("INSERT OR REPLACE INTO retired_ids SELECT id, public_key FROM devices WHERE id = ?", id);
    return this.sql.exec("DELETE FROM devices WHERE id = ?", id).rowsWritten > 0;
  }

  /** Whether the id was a removed device's with another key: whoever still uses that id means the
   *  removed PC, so no other PC may get it. */
  isRetired(id: string, key: string): boolean {
    return this.sql.exec("SELECT 1 FROM retired_ids WHERE id = ? AND key IS NOT ?", id, key).toArray().length > 0;
  }
}
