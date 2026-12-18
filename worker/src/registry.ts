// The enrolled devices, in the hub's own SQLite. Only a token's SHA-256 is kept; an empty one
// matches no token, which is how a device's token is revoked while its record stays. A device
// that signs in with its own key (enroll/) has the key and an empty token.

/** "removing": the site asked for MeshLess to be uninstalled from it, not yet done;
 *  "uninstalled": it was uninstalled on the PC itself, at `state_at`. */
type State = "removing" | "uninstalled";
/** `connected_at`: when it last connected; null until it has connected with its current token.
 *  `disconnected_at`: when its last connection ended; null when the hub has not seen one end.
 *  `version`: the MeshLess version it said it runs when it last connected; null if it did not say.
 *  `claim_hash`, `claim_until`: its installer's one-time code (claim/claim.ts), until it is
 *  traded or the PC connects.
 *  `public_key`: its device key (enroll/sign.ts), one device's at most; null for a device with a token. */
export type Device = {
  id: string; name: string; token_hash: string; state: State | null; state_at: number | null;
  connected_at: number | null; disconnected_at: number | null; version: string | null; claim_hash: string | null; claim_until: number | null;
  public_key: string | null;
};

// Columns added after the table was first made: a hub made before them gets them empty, and each
// device fills them in when it next connects. Never drop or rename one: the rows must stay.
const ADDED_COLUMNS = {
  connected_at: "INTEGER", version: "TEXT", claim_hash: "TEXT", claim_until: "INTEGER", disconnected_at: "INTEGER",
  public_key: "TEXT",
};

export class Registry {
  constructor(private sql: SqlStorage) {
    sql.exec("CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL, " +
      "state TEXT, state_at INTEGER)");
    const columns = sql.exec<{ name: string }>("PRAGMA table_info(devices)").toArray().map((c) => c.name);
    for (const [column, type] of Object.entries(ADDED_COLUMNS)) {
      if (!columns.includes(column)) sql.exec(`ALTER TABLE devices ADD COLUMN ${column} ${type}`);
    }
    sql.exec("CREATE UNIQUE INDEX IF NOT EXISTS devices_key ON devices (public_key)");
  }

  all(): Device[] {
    return this.sql.exec<Device>("SELECT * FROM devices ORDER BY name").toArray();
  }

  get(id: string): Device | undefined {
    return this.sql.exec<Device>("SELECT * FROM devices WHERE id = ?", id).toArray()[0];
  }

  /** Adds a device, or gives an existing one a new name and token and clears the rest of its record
   *  (its key with it). */
  put(id: string, name: string, tokenHash: string): void {
    this.sql.exec("INSERT OR REPLACE INTO devices (id, name, token_hash) VALUES (?, ?, ?)", id, name, tokenHash);
  }

  /** Adds a device that signs in with `key`, under an id no device has. */
  putWithKey(id: string, name: string, key: string): void {
    this.sql.exec("INSERT INTO devices (id, name, token_hash, public_key) VALUES (?, ?, '', ?)", id, name, key);
  }

  byKey(key: string): Device | undefined {
    return this.sql.exec<Device>("SELECT * FROM devices WHERE public_key = ?", key).toArray()[0];
  }

  /** It signs in with `key` from now on, and no more with its token. */
  setKey(id: string, key: string): void {
    this.sql.exec("UPDATE devices SET public_key = ?, token_hash = '' WHERE id = ?", key, id);
  }

  /** False when there is no such device. */
  rename(id: string, name: string): boolean {
    return this.sql.exec("UPDATE devices SET name = ? WHERE id = ?", name, id).rowsWritten > 0;
  }

  /** Records that it connected now, running `version`; its installer's code stops working. */
  connected(id: string, version: string | null): void {
    this.sql.exec("UPDATE devices SET connected_at = ?, version = ?, claim_hash = NULL, claim_until = NULL WHERE id = ?",
      Date.now(), version, id);
  }

  /** Gives it an installer's code, which can be traded for a token until `until` (or until it connects). */
  setClaim(id: string, codeHash: string, until: number): void {
    this.sql.exec("UPDATE devices SET claim_hash = ?, claim_until = ? WHERE id = ?", codeHash, until, id);
  }

  /** Gives it the token for its installer's code, and ends the code in the same statement, so of two
   *  trades of one code only one succeeds. False for a wrong, used or expired code. The code's
   *  SHA-256 is compared by SQLite, not in constant time: the digest of a random 256-bit code leaks
   *  nothing worth timing. */
  redeemClaim(id: string, codeHash: string, tokenHash: string, now: number): boolean {
    return this.sql.exec("UPDATE devices SET token_hash = ?, claim_hash = NULL, claim_until = NULL " +
      "WHERE id = ? AND claim_hash = ? AND claim_until > ?", tokenHash, id, codeHash, now).rowsWritten > 0;
  }

  /** Records that its connection ended now. */
  disconnected(id: string): void {
    this.sql.exec("UPDATE devices SET disconnected_at = ? WHERE id = ?", Date.now(), id);
  }

  /** Records that it has connected at some point, unless a time is already recorded. */
  hasConnected(id: string): void {
    this.sql.exec("UPDATE devices SET connected_at = ? WHERE id = ? AND connected_at IS NULL", Date.now(), id);
  }

  setState(id: string, state: "removing" | null): void {
    this.sql.exec("UPDATE devices SET state = ?, state_at = ? WHERE id = ?", state, state && Date.now(), id);
  }

  /** Keeps the record, marked with the time, and revokes its token or key. */
  markUninstalled(id: string): void {
    this.sql.exec("UPDATE devices SET state = 'uninstalled', state_at = ?, token_hash = '', public_key = NULL " +
      "WHERE id = ?", Date.now(), id);
  }

  /** False when there is no such device. */
  delete(id: string): boolean {
    return this.sql.exec("DELETE FROM devices WHERE id = ?", id).rowsWritten > 0;
  }
}
