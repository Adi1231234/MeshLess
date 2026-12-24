// CLIENT_TOKEN is replaced while sockets are open. Cloudflare starts the hub's object again with the
// new secret and keeps its hibernating sockets: those the old token opened end there and hear and
// reach nothing more, and every other socket goes on.
import { env, evictDurableObject, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeAll, expect, it } from "vitest";
import { MCP, withActor } from "../src/actor";
import { Hub } from "../src/hub";
import { WATCH } from "../src/sockets";
import { fromSite, signedIn } from "./lib/access";
import { closeSockets, heard, HUB, listDevice, listen, openSocket } from "./lib/hub";
import { closedWith, connectDevice, enrollDevice } from "./lib/keys";

let person = "";
beforeAll(async () => { person = await signedIn(); });
const hub = () => env.HUB.getByName("hub");

/** The hub starts again on its own storage and sockets, with `token` as its secret. */
async function startWith(token: string, state: DurableObjectState): Promise<Hub> {
  const started = new Hub(state, { ...env, CLIENT_TOKEN: token });
  await state.blockConcurrencyWhile(async () => {}); // after what its constructor waits for
  return started;
}

/** The hub's own end of the open socket whose tag starts with `tag`. */
const hubEnd = (state: DurableObjectState, tag: string) =>
  state.getWebSockets().find((ws) => state.getTags(ws)[0].startsWith(tag) && ws.readyState === WebSocket.OPEN);

const offer = (id: string, session: string) => JSON.stringify({ to: `device:${id}`, type: "offer", session });

async function device(id: string) {
  const ws = await connectDevice(id, await enrollDevice(id));
  return { ws, got: listen(ws) };
}

/** A socket of a person on the site, with the messages it gets. */
async function siteSocket(path: string) {
  const ws = (await fromSite(person, path, { headers: { Upgrade: "websocket" } })).webSocket!;
  return { ws, got: listen(ws) };
}

afterEach(closeSockets);

it("ends a client's and a watcher's socket of the old token, which hear and reach nothing more", async () => {
  const pc = await device("pc-stolen");
  const [client, watcher] = [await openSocket("/ws/client"), await openSocket("/ws/watch")];
  await heard(watcher, (m: { type: string }) => m.type === "enroll");
  const ends = Promise.all([closedWith(client.ws), closedWith(watcher.ws)]);
  const before = watcher.got.length;

  await runInDurableObject(hub(), async (_, state) => {
    const held = hubEnd(state, "client:")!;
    const started = await startWith("a new token", state);
    await started.webSocketMessage(held, offer("pc-stolen", "s-late")); // sent before the close reached it
  });
  const rename = { method: "PATCH", body: JSON.stringify({ name: "Renamed" }) }; // every watcher is told
  const renamed = await fromSite(person, "/api/devices?id=pc-stolen", rename);
  expect(await renamed.json()).toMatchObject({ name: "Renamed" }); // read whole, or evicting the hub waits for it

  expect([client.got, pc.got]).toEqual([[], []]);
  expect(watcher.got).toHaveLength(before);
  expect((await ends).map((end) => end.code)).toEqual([4001, 4001]);
  pc.ws.close();
});

it("keeps a device's socket and a site person's when the token is replaced", async () => {
  const pc = await device("pc-kept");
  const [client, watcher] = [await siteSocket("/ws/client"), await siteSocket("/ws/watch")];
  await runInDurableObject(hub(), async (_, state) => { await startWith("a new token", state); });
  client.ws.send(offer("pc-kept", "s-site"));
  expect(await heard(pc, () => true)).toMatchObject({ type: "offer", session: "s-site" });
  await heard(watcher, (m: { type: string }) => m.type === "event");
  expect((await listDevice("pc-kept"))?.online).toBe(true);
  for (const { ws } of [pc, client, watcher]) ws.close();
});

it("keeps the sockets of today's token when the hub wakes from hibernation", async () => {
  const pc = await device("pc-awake");
  const client = await openSocket("/ws/client");
  await evictDurableObject(hub(), { webSockets: "hibernate" });
  client.ws.send(offer("pc-awake", "s-awake"));
  expect(await heard(pc, () => true)).toMatchObject({ type: "offer", session: "s-awake" });
  pc.ws.close();
});

it("ends a socket from before the hub noted its token when it next sends, and takes a new one", async () => {
  const pc = await device("pc-deployed");
  const old = await openSocket("/ws/client");
  await runInDurableObject(hub(), (_, state) => hubEnd(state, "client:")!.serializeAttachment({ actor: MCP }));
  const end = closedWith(old.ws);
  await evictDurableObject(hub(), { webSockets: "hibernate" });
  old.ws.send(offer("pc-deployed", "s-old")); // wakes the hub
  expect((await end).code).toBe(4001);
  (await openSocket("/ws/client")).ws.send(offer("pc-deployed", "s-new"));
  expect(await heard(pc, () => true)).toMatchObject({ type: "offer", session: "s-new" });
  pc.ws.close();
});

it("refuses a socket of the old token that a Worker not yet on the new version let through", async () => {
  const headers = { Upgrade: "websocket", Authorization: "Bearer the old token" };
  for (const path of ["/ws/client", "/ws/watch"]) {
    expect((await hub().fetch(withActor(new Request(`${HUB}${path}`, { headers }), MCP))).status).toBe(401);
  }
});
