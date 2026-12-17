// Tokens are random strings; only their SHA-256 is ever stored or compared.

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return new Uint8Array(digest).toHex();
}

export function newToken(): string {
  return crypto.getRandomValues(new Uint8Array(32)).toBase64({ alphabet: "base64url", omitPadding: true });
}

export function bearer(request: Request): string | null {
  const header = request.headers.get("Authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7) : null;
}

/** Constant-time comparison of two hex digests (Workers' own timingSafeEqual). */
export function sameDigest(a: string, b: string): boolean {
  const encoder = new TextEncoder();
  return a.length === b.length && crypto.subtle.timingSafeEqual(encoder.encode(a), encoder.encode(b));
}

/** Is this request from a client program (the MCP, `forward`)? Checked against CLIENT_TOKEN. */
export async function isClient(request: Request, env: { CLIENT_TOKEN: string }): Promise<boolean> {
  const token = bearer(request);
  return token !== null && sameDigest(await sha256(token), await sha256(env.CLIENT_TOKEN));
}
