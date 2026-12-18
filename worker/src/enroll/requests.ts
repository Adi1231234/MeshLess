// The PCs waiting to join (GET /ws/enroll), in the hub's own SQLite: each with its device key and
// what it said of itself, until the site approves or rejects it or it ends, 24 hours after it was
// made. An IP may have only so many waiting, and the hub only so many in all.

export const REQUEST_LIFETIME_MS = 24 * 60 * 60 * 1000;
export const MAX_PER_IP = 5;
export const MAX_WAITING = 20;

/** What a PC says of itself; `ip` and the times are the hub's own. */
export type Details = { computer: string; user: string; windows: string; version: string | null; ip: string };
export type JoinRequest = Details & { id: string; key: string; requested_at: number; expires_at: number };

export class Requests {
  constructor(private sql: SqlStorage) {
    sql.exec("CREATE TABLE IF NOT EXISTS enroll_requests (id TEXT PRIMARY KEY, key TEXT NOT NULL UNIQUE, " +
      "computer TEXT NOT NULL, user TEXT NOT NULL, windows TEXT NOT NULL, version TEXT, ip TEXT NOT NULL, " +
      "requested_at INTEGER NOT NULL, expires_at INTEGER NOT NULL)");
  }

  /** Oldest first. */
  all(): JoinRequest[] {
    return this.sql.exec<JoinRequest>("SELECT * FROM enroll_requests ORDER BY requested_at, id").toArray();
  }

  get(id: string): JoinRequest | undefined {
    return this.sql.exec<JoinRequest>("SELECT * FROM enroll_requests WHERE id = ?", id).toArray()[0];
  }

  byKey(key: string): JoinRequest | undefined {
    return this.sql.exec<JoinRequest>("SELECT * FROM enroll_requests WHERE key = ?", key).toArray()[0];
  }

  /** A new request, or null when its IP or the hub has as many waiting as it may. */
  add(key: string, d: Details, now: number): JoinRequest | null {
    const count = (where: string, ...values: string[]) =>
      this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM enroll_requests ${where}`, ...values).one().n;
    if (count("WHERE ip = ?", d.ip) >= MAX_PER_IP || count("") >= MAX_WAITING) return null;
    return this.sql.exec<JoinRequest>("INSERT INTO enroll_requests (id, key, computer, user, windows, version, ip, " +
      "requested_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *", crypto.randomUUID(), key, d.computer,
    d.user, d.windows, d.version, d.ip, now, now + REQUEST_LIFETIME_MS).one();
  }

  /** The same PC asked again: it keeps its id and start, and takes what it says now. */
  update(id: string, d: Details): JoinRequest {
    return this.sql.exec<JoinRequest>("UPDATE enroll_requests SET computer = ?, user = ?, windows = ?, version = ?, " +
      "ip = ? WHERE id = ? RETURNING *", d.computer, d.user, d.windows, d.version, d.ip, id).one();
  }

  /** The request as it was, or undefined when there is no such request. */
  delete(id: string): JoinRequest | undefined {
    return this.sql.exec<JoinRequest>("DELETE FROM enroll_requests WHERE id = ? RETURNING *", id).toArray()[0];
  }

  /** The requests that have ended by `now`, taken off the list. */
  deleteEnded(now: number): JoinRequest[] {
    return this.sql.exec<JoinRequest>("DELETE FROM enroll_requests WHERE expires_at <= ? RETURNING *", now).toArray();
  }

  /** When the next request ends; null when none waits. */
  nextEnd(): number | null {
    return this.sql.exec<{ at: number | null }>("SELECT MIN(expires_at) AS at FROM enroll_requests").one().at;
  }
}
