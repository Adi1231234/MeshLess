// A device whose line died without a close (its power or its network gone): the runtime still holds
// its socket open, and only the pings that stopped tell. The clock is moved instead of waited for.
import { env, evictDurableObject, runInDurableObject } from "cloudflare:test";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { EventLog } from "../src/events/log";
import { recordStart, VERSION_KEY } from "../src/events/started";
import { closeSockets, eventsOf, heard, listDevice, listen, nextMessage, openSocket } from "./lib/hub";
import { connectDevice, enrollDevice } from "./lib/keys";

type Pushed = { devices?: { id: string; online: boolean }[] };

const hub = () => env.HUB.getByName("hub");
const pass = (seconds: number) => vi.setSystemTime(Date.now() + seconds * 1000);

/** Device `id`, connected, its last ping just answered. */
async function pinging(id: string) {
  const k = await enrollDevice(id);
  const ws = await connectDevice(id, k);
  const got = listen(ws);
  ws.send("ping");
  await expect.poll(() => got).toEqual(["pong"]);
  return { k, ws };
}

beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); });
afterEach(() => {
  vi.useRealTimers();
  closeSockets();
});

it("lists a device that went silent as offline since its last ping, and logs it once", async () => {
  await pinging("silent-listed");
  const lastPing = Date.now();
  pass(91);
  const listed = await listDevice("silent-listed") as { online: boolean; disconnectedAt: string } | undefined;
  expect(listed?.online).toBe(false);
  expect(Math.abs(Date.parse(listed!.disconnectedAt) - lastPing)).toBeLessThan(5000);
  await listDevice("silent-listed");
  expect((await eventsOf("silent-listed")).filter((e) => e.type === "disconnected")).toHaveLength(1);
});

it("does the same for one that died before its first ping", async () => {
  (await connectDevice("silent-early", await enrollDevice("silent-early"))).accept();
  pass(91);
  expect((await listDevice("silent-early"))?.online).toBe(false);
});

it("keeps a device through 75 s without a ping, the longest a live one goes", async () => {
  const { ws } = await pinging("silent-brief");
  pass(75);
  expect((await listDevice("silent-brief"))?.online).toBe(true);
  ws.close();
});

it("knows after the hub slept that a device connected long ago still pings", async () => {
  const { ws } = await pinging("silent-slept");
  await runInDurableObject(hub(), (_, state) => {
    state.storage.sql.exec("UPDATE devices SET connected_at = ? WHERE id = 'silent-slept'", Date.now() - 3_600_000);
  });
  await evictDurableObject(hub(), { webSockets: "hibernate" });
  expect((await listDevice("silent-slept"))?.online).toBe(true);
  ws.close();
});

it("gives a socket without a known ping its time again after a deploy, which keeps sockets open", async () => {
  const ws = await connectDevice("silent-deploy", await enrollDevice("silent-deploy"));
  ws.accept();
  pass(91);
  await runInDurableObject(hub(), (_, state) => {
    state.storage.kv.delete(VERSION_KEY); // the next start is another version's
    recordStart(state, new EventLog(state.storage.sql, () => undefined), "new");
  });
  expect((await listDevice("silent-deploy"))?.online).toBe(true);
  ws.close();
});

it("answers an offer to a silent device unreachable at once, and tells the site's open pages", async () => {
  await pinging("silent-offer");
  const page = await openSocket("/ws/watch");
  const client = await openSocket("/ws/client");
  const told = nextMessage<Pushed>(page.ws, (m) => m.devices?.some((d) => d.id === "silent-offer" && !d.online) ?? false);
  pass(91);
  client.ws.send(JSON.stringify({ to: "device:silent-offer", type: "offer", session: "s1" }));
  expect(await heard(client, () => true)).toMatchObject({ type: "error", error: "unreachable", session: "s1" });
  await told;
});

it("takes a silent device back when it reconnects", async () => {
  const { k } = await pinging("silent-back");
  pass(91);
  const ws = await connectDevice("silent-back", k);
  ws.accept();
  expect((await listDevice("silent-back"))?.online).toBe(true);
  expect((await eventsOf("silent-back")).filter((e) => e.type === "disconnected")).toHaveLength(1);
  ws.close();
});
