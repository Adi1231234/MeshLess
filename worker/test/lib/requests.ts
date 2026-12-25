// The PCs asking to join, as the site sees and answers them in the hub's tests.
import { SELF } from "cloudflare:test";
import { fromSite } from "./access";
import { asClient, heard, HUB, listen, type Entry } from "./hub";
import { askToJoin, type DeviceKey } from "./keys";

export type Listed = { id: string; computer: string; user: string; windows: string; version: string | null;
  ip: string; requestedAt: string; expiresAt: string; online: boolean; shared: string[] };

export const waitingList = async (token: string) => (await fromSite(token, "/api/enroll")).json<Listed[]>();

export const answer = (token: string, how: "approve" | "reject", id: string, body: object = {}) =>
  fromSite(token, `/api/enroll/${how}?id=${id}`, { method: "POST", body: JSON.stringify(body) });

/** Approves as the site does: with the id the hub shows for the name (the computer's by default). */
export async function approve(token: string, id: string, body: { name?: string; confirm?: boolean } = {}): Promise<Response> {
  const query = new URLSearchParams({ id, ...(body.name !== undefined && { name: body.name }) });
  const shown = await (await fromSite(token, `/api/enroll/name?${query}`)).json<{ id: string }>();
  return answer(token, "approve", id, { ...body, deviceId: shown.id });
}

/** Rejects every waiting request, so each test starts with none. */
export async function rejectAll(token: string): Promise<void> {
  for (const asked of await waitingList(token)) await answer(token, "reject", asked.id);
}

export type Asking = { ws: WebSocket; got: { from?: string; type: string; request?: string; id?: string }[] };

/** A PC asking to join, once the hub told it how it stands (its first message), with all it has
 *  told it so far. */
export async function asking(k: DeviceKey, computer: string, ip: string): Promise<Asking> {
  const reply = await askToJoin(k, computer, ip);
  if (!reply.webSocket) throw new Error(`asking to join refused: ${reply.status}`);
  const ws = reply.webSocket;
  const texts = listen(ws);
  await heard({ ws, got: texts }, () => true);
  return { ws, get got() { return texts.map((t) => JSON.parse(t)); } };
}

/** What the hub pushes to the site's pages when the list of waiting PCs changes. */
export type Pushed = { type: string; requests?: { id: string; online: boolean }[] };

/** The log's entries of type `type` about request `request`, newest first. */
export async function enrollEvents(type: string, request: string): Promise<Entry[]> {
  const all = await (await SELF.fetch(`${HUB}/api/events?limit=200`, { headers: asClient })).json<Entry[]>();
  return all.filter((e) => e.type === type && e.detail?.request === request);
}
