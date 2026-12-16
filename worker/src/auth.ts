// Tokens are random strings; only their SHA-256 is ever stored or compared.

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function newToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/[+/=]/g, (c) => ({ "+": "-", "/": "_", "=": "" })[c]!);
}

export function bearer(request: Request): string | null {
  const header = request.headers.get("Authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice(7) : null;
}

/** Constant-time comparison of two hex digests of equal length. */
export function sameDigest(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Is this request from a client (operator, MCP, site)? Checked against the CLIENT_TOKEN secret. */
export async function isClient(request: Request, env: { CLIENT_TOKEN: string }): Promise<boolean> {
  const token = bearer(request) ?? new URL(request.url).searchParams.get("token");
  return token !== null && sameDigest(await sha256(token), await sha256(env.CLIENT_TOKEN));
}
