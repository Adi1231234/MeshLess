// What the hub reads from a request besides its token (auth.ts).

/** The fields a device route's JSON body may hold. */
export type Body = { id?: unknown; name?: unknown };

/** The JSON object a request carries; a body that is not one (none, not JSON, null, a number, a
 *  list) has no fields, so the route answers which one it is missing. */
export async function readBody(request: Request): Promise<Body> {
  const value: unknown = await request.json().catch(() => null);
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value : {};
}

export const isUpgrade = (request: Request) => request.headers.get("Upgrade")?.toLowerCase() === "websocket";
