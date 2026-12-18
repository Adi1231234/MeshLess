// A device key's signatures (docs/protocol.md, "Signing in with the key"): the lines a device
// signs, the Authorization header that carries its signature, and their check with WebCrypto's
// Ed25519. Keys, nonces and signatures are base64url without padding.

export const AUTH_CONTEXT = "meshless-device-auth-v1";
export const REGISTER_CONTEXT = "meshless-device-register-v1";

export const toBase64url = (bytes: Uint8Array) => bytes.toBase64({ alphabet: "base64url", omitPadding: true });

/** The bytes of base64url text, or null when it is not that. */
export function fromBase64url(text: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) return null;
  try {
    return Uint8Array.fromBase64(text, { alphabet: "base64url" });
  } catch {
    return null;
  }
}

/** The key, as the hub keeps it, when `signature` is its signature of `lines` (joined by LF, none
 *  at the end); else null. Written back from its bytes, so one key has one spelling. */
export async function signedBy(key: string, signature: string, lines: string[]): Promise<string | null> {
  const raw = fromBase64url(key);
  const signed = fromBase64url(signature);
  if (raw?.length !== 32 || signed?.length !== 64) return null;
  try {
    const imported = await crypto.subtle.importKey("raw", raw, { name: "Ed25519" }, false, ["verify"]);
    const valid = await crypto.subtle.verify("Ed25519", imported, signed, new TextEncoder().encode(lines.join("\n")));
    return valid ? toBase64url(raw) : null;
  } catch {
    return null; // a point that is no Ed25519 key
  }
}

export type KeyAuth = { key: string; nonce: string; signature: string };

/** `Authorization: Ed25519 <key>.<nonce>.<signature>`, or null when the request has no such header. */
export function readKeyAuth(request: Request): KeyAuth | null {
  const header = request.headers.get("Authorization") ?? "";
  if (!header.startsWith("Ed25519 ")) return null;
  const parts = header.slice(8).split(".");
  return parts.length === 3 ? { key: parts[0], nonce: parts[1], signature: parts[2] } : null;
}
