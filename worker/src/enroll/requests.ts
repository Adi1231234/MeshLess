// The PCs waiting to join (GET /ws/enroll), in the hub's own SQLite: each with its device key and
// what it said of itself, until the site approves or rejects it or it ends, 24 hours after it was
// made. The hub keeps only so many, and one network (network.ts) only so many of them; when all
// places are taken they are shared evenly, so a few networks cannot keep every other PC out.
import { networkOf } from "./network";

export const REQUEST_LIFETIME_MS = 24 * 60 * 60 * 1000;
export const MAX_PER_NETWORK = 5;
export const MAX_WAITING = 20;

/** What a PC says of itself; `ip` (where it first asked from) and the times are the hub's own. */
export type Details = { computer: string; user: string; windows: string; version: string | null; ip: string };
export type JoinRequest = Details & { id: string; key: string; requested_at: number; expires_at: number };
export type Added = { asked: JoinRequest; displaced?: JoinRequest };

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

  /** A new request, and the one that made room for it, if one had to: when all places are taken,
   *  the newest of the network with the most, if that has more than this one's network then has.
   *  Null when there is no place for it. */
  add(key: string, d: Details, now: number): Added | null {
    const waiting = this.all();
    const networks = Map.groupBy(waiting, (r) => networkOf(r.ip));
    const own = networks.get(networkOf(d.ip))?.length ?? 0;
    if (own >= MAX_PER_NETWORK) return null;
    if (waiting.length < MAX_WAITING) return { asked: this.insert(key, d, now) };
    const most = [...networks.values()].reduce((a, b) => (b.length > a.length ? b : a));
    if (most.length <= own + 1) return null;
    const displaced = this.delete(most[most.length - 1].id);
    return { asked: this.insert(key, d, now), displaced };
  }

  private insert(key: string, d: Details, now: number): JoinRequest {
    return this.sql.exec<JoinRequest>("INSERT INTO enroll_requests (id, key, computer, user, windows, version, ip, " +
      "requested_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *", crypto.randomUUID(), key, d.computer,
    d.user, d.windows, d.version, d.ip, now, now + REQUEST_LIFETIME_MS).one();
  }

  /** The same PC asked again: it takes what it says now, and keeps its id, its start and the IP it
   *  first asked from, so moving a request does not make room for more at the old IP. */
  update(id: string, d: Details): JoinRequest {
    return this.sql.exec<JoinRequest>("UPDATE enroll_requests SET computer = ?, user = ?, windows = ?, version = ? " +
      "WHERE id = ? RETURNING *", d.computer, d.user, d.windows, d.version, id).one();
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
