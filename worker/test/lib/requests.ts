// The PCs asking to join, as the site sees and answers them in the hub's tests.
import { SELF } from "cloudflare:test";
import { fromSite } from "./access";
import { asClient, HUB, listen, settle, type Entry } from "./hub";
import { askToJoin, type DeviceKey } from "./keys";

export type Listed = { id: string; computer: string; user: string; windows: string; version: string | null;
  ip: string; requestedAt: string; expiresAt: string; online: boolean; shared: string[] };

export const waitingList = async (token: string) => (await fromSite(token, "/api/enroll")).json<Listed[]>();

export const answer = (token: string, how: "approve" | "reject", id: string, body: object = {}) =>
  fromSite(token, `/api/enroll/${how}?id=${id}`, { method: "POST", body: JSON.stringify(body) });

/** Rejects every waiting request, so each test starts with none. */
export async function rejectAll(token: string): Promise<void> {
  for (const asked of await waitingList(token)) await answer(token, "reject", asked.id);
}

export type Asking = { ws: WebSocket; got: { from?: string; type: string; request?: string; id?: string }[] };

/** A PC asking to join, its socket accepted, with what the hub has told it so far. */
export async function asking(k: DeviceKey, computer: string, ip: string): Promise<Asking> {
  const reply = await askToJoin(k, computer, ip);
  if (!reply.webSocket) throw new Error(`asking to join refused: ${reply.status}`);
  const texts = listen(reply.webSocket);
  await settle();
  return { ws: reply.webSocket, get got() { return texts.map((t) => JSON.parse(t)); } };
}

/** The log's entries of type `type` about request `request`, newest first. */
export async function enrollEvents(type: string, request: string): Promise<Entry[]> {
  const all = await (await SELF.fetch(`${HUB}/api/events?limit=200`, { headers: asClient })).json<Entry[]>();
  return all.filter((e) => e.type === type && e.detail?.request === request);
}
