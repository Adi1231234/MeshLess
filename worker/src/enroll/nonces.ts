// The nonces a device signs to sign in with its key (GET /api/challenge): 16 random bytes and the
// time it ends, under the hub's HMAC, so giving one out keeps nothing and asking for many fills
// nothing. Only a nonce that was used is kept, until it ends, so it works once.
import { fromBase64url, toBase64url } from "./sign";

export const NONCE_LIFETIME_MS = 60_000;
const SECRET = "enroll.nonce-secret"; // the HMAC key, in the hub's own storage
const BODY = 24; // random 16, then the end time as a float64 of milliseconds
const MAC = 32;

export class Nonces {
  private key?: Promise<CryptoKey>;

  constructor(private ctx: DurableObjectState) {
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS used_nonces (nonce TEXT PRIMARY KEY, until INTEGER NOT NULL)");
  }

  async issue(now = Date.now()): Promise<string> {
    const body = new Uint8Array(BODY);
    crypto.getRandomValues(body.subarray(0, 16));
    new DataView(body.buffer).setFloat64(16, now + NONCE_LIFETIME_MS);
    const mac = new Uint8Array(await crypto.subtle.sign("HMAC", await this.secret(), body));
    const nonce = new Uint8Array(BODY + MAC);
    nonce.set(body);
    nonce.set(mac, BODY);
    return toBase64url(nonce);
  }

  /** True once for a nonce this hub gave out that has not ended; from then on it is used. */
  async use(nonce: string, now = Date.now()): Promise<boolean> {
    const bytes = nonce.length <= 128 ? fromBase64url(nonce) : null;
    if (bytes?.length !== BODY + MAC) return false;
    const body = bytes.subarray(0, BODY);
    const until = new DataView(bytes.buffer, bytes.byteOffset).getFloat64(16);
    if (!(until > now && (await crypto.subtle.verify("HMAC", await this.secret(), bytes.subarray(BODY), body)))) {
      return false;
    }
    const sql = this.ctx.storage.sql;
    sql.exec("DELETE FROM used_nonces WHERE until <= ?", now);
    return sql.exec("INSERT OR IGNORE INTO used_nonces (nonce, until) VALUES (?, ?)", toBase64url(body), until).rowsWritten > 0;
  }

  private secret(): Promise<CryptoKey> {
    this.key ??= this.importSecret();
    return this.key;
  }

  private importSecret(): Promise<CryptoKey> {
    const kv = this.ctx.storage.kv;
    let kept = kv.get<string>(SECRET);
    if (kept === undefined) {
      kept = toBase64url(crypto.getRandomValues(new Uint8Array(32)));
      kv.put(SECRET, kept);
    }
    return crypto.subtle.importKey("raw", fromBase64url(kept) ?? new Uint8Array(), { name: "HMAC", hash: "SHA-256" },
      false, ["sign", "verify"]);
  }
}
