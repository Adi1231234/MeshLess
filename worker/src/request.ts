// What the hub reads from a request besides its token (auth.ts).

/** The fields a device route's JSON body may hold; `confirm` approves a PC that asks to join
 *  despite a warning, and `deviceId` is the id the person saw it would get (enroll/); `devices` is
 *  a copy to restore (restore/). */
export type Body = { id?: unknown; name?: unknown; confirm?: unknown; deviceId?: unknown; devices?: unknown };

/** The JSON object a request carries; a body that is not one (none, not JSON, null, a number, a
 *  list) has no fields, so the route answers which one it is missing. */
export async function readBody(request: Request): Promise<Body> {
  const value: unknown = await request.json().catch(() => null);
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value : {};
}

export const isUpgrade = (request: Request) => request.headers.get("Upgrade")?.toLowerCase() === "websocket";

// The version a device says it runs (`/ws/device?v=0.8.4`); anything else is not kept.
export const versionOf = (url: URL) => url.searchParams.get("v")?.match(/^[\w.+-]{1,32}$/)?.[0] ?? null;
