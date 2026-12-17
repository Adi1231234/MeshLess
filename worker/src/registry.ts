// The enrolled devices, in the hub's own SQLite. Only a token's SHA-256 is kept; an empty one
// matches no token, which is how a device's token is revoked while its record stays.

/** "removing": the site asked for MeshLess to be uninstalled from it, not yet done;
 *  "uninstalled": it was uninstalled on the PC itself, at `state_at`. */
type State = "removing" | "uninstalled";
/** `connected_at`: when it last connected; null until it has connected with its current token. */
export type Device = {
  id: string; name: string; token_hash: string; state: State | null; state_at: number | null;
  connected_at: number | null;
};

const hasColumn = (sql: SqlStorage, column: string) =>
  sql.exec<{ name: string }>("PRAGMA table_info(devices)").toArray().some((c) => c.name === column);

export class Registry {
  constructor(private sql: SqlStorage) {
    sql.exec(
      "CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL, " +
        "state TEXT, state_at INTEGER, connected_at INTEGER)",
    );
    // A hub made before connected_at gets it empty; each device fills it in when it next connects.
    if (!hasColumn(sql, "connected_at")) sql.exec("ALTER TABLE devices ADD COLUMN connected_at INTEGER");
  }

  all(): Device[] {
    return this.sql.exec<Device>("SELECT * FROM devices ORDER BY name").toArray();
  }

  get(id: string): Device | undefined {
    return this.sql.exec<Device>("SELECT * FROM devices WHERE id = ?", id).toArray()[0];
  }

  /** Adds a device, or gives an existing one a new name and token and clears its state and when it
   *  last connected. */
  put(id: string, name: string, tokenHash: string): void {
    this.sql.exec("INSERT OR REPLACE INTO devices (id, name, token_hash) VALUES (?, ?, ?)", id, name, tokenHash);
  }

  /** False when there is no such device. */
  rename(id: string, name: string): boolean {
    return this.sql.exec("UPDATE devices SET name = ? WHERE id = ?", name, id).rowsWritten > 0;
  }

  /** Records that it connected now; `ifUnknown` keeps a time already recorded. */
  connected(id: string, ifUnknown = false): void {
    const unknown = ifUnknown ? " AND connected_at IS NULL" : "";
    this.sql.exec(`UPDATE devices SET connected_at = ? WHERE id = ?${unknown}`, Date.now(), id);
  }

  setState(id: string, state: "removing" | null): void {
    this.sql.exec("UPDATE devices SET state = ?, state_at = ? WHERE id = ?", state, state && Date.now(), id);
  }

  /** Keeps the record, marked with the time, and revokes its token. */
  markUninstalled(id: string): void {
    this.sql.exec("UPDATE devices SET state = 'uninstalled', state_at = ?, token_hash = '' WHERE id = ?", Date.now(), id);
  }

  /** False when there is no such device. */
  delete(id: string): boolean {
    return this.sql.exec("DELETE FROM devices WHERE id = ?", id).rowsWritten > 0;
  }
}
