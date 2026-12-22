// GET /ws/watch: the site's open pages hear of every change at once, and a watcher only listens.
import { SELF } from "cloudflare:test";
import { afterEach, expect, it } from "vitest";
import { asClient, closeSockets, eventsOf, heard, HUB, listDevice, listen, nextMessage, openSocket } from "./lib/hub";
import { connectDevice, enrollDevice } from "./lib/keys";

afterEach(closeSockets);

type Pushed = { type: string; devices?: { id: string; name: string; online: boolean; disconnectedAt: string | null }[];
  event?: { device: string; type: string } };
const lists = (id: string, field: "name" | "online", value: unknown) => (m: Pushed) =>
  m.devices?.some((d) => d.id === id && d[field] === value) ?? false;

it("sends the list on open, then on each connect and disconnect, with the log's entries", async () => {
  const k = await enrollDevice("pc-watched");
  const page = await openSocket("/ws/watch");
  const first = await heard<Pushed>(page, () => true);
  expect(first.type).toBe("devices");
  expect(lists("pc-watched", "online", false)(first)).toBe(true);

  const device = await connectDevice("pc-watched", k);
  await heard(page, lists("pc-watched", "online", true));
  await heard<Pushed>(page, (m) => m.event?.device === "pc-watched" && m.event.type === "connected");

  const gone = nextMessage(page.ws, lists("pc-watched", "online", false));
  device.accept();
  device.close(1001, "going away");
  const offline = (await gone).devices?.find((d) => d.id === "pc-watched");
  expect(offline?.online).toBe(false);
  expect(Date.parse(offline?.disconnectedAt ?? "")).toBeGreaterThan(Date.now() - 60_000);
  const [left] = await eventsOf("pc-watched");
  expect(left).toMatchObject({ type: "disconnected", actor: null, detail: { code: 1001, reason: "going away" } });
});

it("tells watchers of a change a client makes", async () => {
  await enrollDevice("pc-renamed");
  const page = await openSocket("/ws/watch");
  await SELF.fetch(`${HUB}/api/devices?id=pc-renamed`, { method: "PATCH", headers: asClient, body: '{"name":"Till 2"}' });
  await heard(page, lists("pc-renamed", "name", "Till 2"));
});

it("passes nothing a watcher sends", async () => {
  const ws = await connectDevice("pc-quiet", await enrollDevice("pc-quiet"));
  const got = listen(ws);
  const offer = (session: string) => JSON.stringify({ to: "device:pc-quiet", type: "offer", session });
  (await openSocket("/ws/watch")).ws.send(offer("watcher"));
  (await openSocket("/ws/client")).ws.send(offer("client")); // passed on: by then the watcher's was read
  await heard({ ws, got }, () => true);
  expect(got.map((m) => JSON.parse(m).session)).toEqual(["client"]);
  expect((await listDevice("pc-quiet"))?.online).toBe(true);
});
