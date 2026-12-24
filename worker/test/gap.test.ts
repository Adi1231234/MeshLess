// A device whose connection has just dropped, alone or with every other when Cloudflare restarts
// the hub, is back within seconds: what a client sends it meanwhile waits for it. A device that is
// away for longer is unreachable at once.
import { env, evictDurableObject, runInDurableObject } from "cloudflare:test";
import { afterEach, expect, it } from "vitest";
import { closeSockets, heard, listDevice, listen, openSocket } from "./lib/hub";
import { connectDevice, type DeviceKey, enrollDevice } from "./lib/keys";

type Message = { type: string; error?: string; to?: string; session?: string };

const hub = () => env.HUB.getByName("hub");
const types = (got: string[]) => got.map((text) => (JSON.parse(text) as Message).type);
const send = (ws: WebSocket, id: string, type: string) =>
  ws.send(JSON.stringify({ to: `device:${id}`, type, session: `s-${id}`, ...(type === "candidate" && { candidate: {} }) }));
const soon = <T>(read: () => T) => expect.poll(read, { timeout: 4000 });
const isOffline = (id: string) => soon(async () => (await listDevice(id))?.online).toBe(false);

/** Device `id`, connected once and then dropped. */
async function dropped(id: string): Promise<DeviceKey> {
  const k = await enrollDevice(id);
  const ws = await connectDevice(id, k);
  ws.accept();
  ws.close(1000);
  await isOffline(id);
  return k;
}

/** Makes it `seconds` since `id` connected and went away. */
const wentAway = (id: string, seconds: number) => runInDurableObject(hub(), (_, state) => {
  const then = Date.now() - seconds * 1000;
  state.storage.sql.exec("UPDATE devices SET connected_at = ?, disconnected_at = ? WHERE id = ?", then, then, id);
});

/** Device `id` comes back and gets `passedOn`, in order; the client, whose messages are `client`, gets no error. */
async function comesBackTo(passedOn: string[], id: string, k: DeviceKey, client: string[]) {
  const ws = await connectDevice(id, k);
  const got = listen(ws);
  await soon(() => ({ device: types(got), client })).toEqual({ device: passedOn, client: [] });
  ws.close();
}

afterEach(closeSockets);

it("keeps a client's offer and candidate, in order, for a device that has just dropped", async () => {
  const k = await dropped("gap-alone");
  const { ws, got } = await openSocket("/ws/client");
  send(ws, "gap-alone", "offer");
  send(ws, "gap-alone", "candidate");
  await comesBackTo(["offer", "candidate"], "gap-alone", k, got);
});

it("keeps them for a device that a restart of the hub cut off", async () => {
  const k = await enrollDevice("gap-restart");
  await connectDevice("gap-restart", k);
  await evictDurableObject(hub(), { webSockets: "close" });
  await isOffline("gap-restart");
  const { ws, got } = await openSocket("/ws/client");
  send(ws, "gap-restart", "offer");
  send(ws, "gap-restart", "candidate");
  await comesBackTo(["offer", "candidate"], "gap-restart", k, got);
});

it("passes them on at once, and says nothing of a drop, after the hub slept", async () => {
  const ws = await connectDevice("gap-slept", await enrollDevice("gap-slept"));
  const got = listen(ws);
  await evictDurableObject(hub(), { webSockets: "hibernate" });
  const client = await openSocket("/ws/client");
  send(client.ws, "gap-slept", "offer");
  await soon(() => types(got)).toEqual(["offer"]);
  expect(await listDevice("gap-slept")).toMatchObject({ online: true, disconnectedAt: null });
  ws.close();
});

it("answers unreachable once a device that dropped has not come back in time", async () => {
  await dropped("gap-late");
  await wentAway("gap-late", 14);
  const client = await openSocket("/ws/client");
  send(client.ws, "gap-late", "offer");
  expect(await heard<Message>(client, () => true)).toEqual(
    { type: "error", error: "unreachable", to: "device:gap-late", session: "s-gap-late" });
});

it.each(["stays", "restarts"])("answers unreachable at once for a device long away, when the hub %s", async (hubDoes) => {
  const id = `gap-long-${hubDoes}`;
  await dropped(id);
  await wentAway(id, 60);
  if (hubDoes === "restarts") await evictDurableObject(hub(), { webSockets: "close" });
  const client = await openSocket("/ws/client");
  send(client.ws, id, "offer");
  expect((await heard<Message>(client, () => true)).error).toBe("unreachable");
});

it("does not pass on the offer of a client that left while it waited", async () => {
  const k = await dropped("gap-left");
  const gone = await openSocket("/ws/client");
  send(gone.ws, "gap-left", "offer");
  gone.ws.close();
  const { ws, got } = await openSocket("/ws/client");
  send(ws, "gap-left", "candidate");
  await comesBackTo(["candidate"], "gap-left", k, got);
});
