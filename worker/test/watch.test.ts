// GET /ws/watch: the site's open pages hear of every change at once, and a watcher only listens.
import { SELF } from "cloudflare:test";
import { afterEach, expect, it } from "vitest";
import { asClient, closeSockets, connectDevice, enrollDevice, eventsOf, HUB, listDevice, listen, nextMessage, openSocket, settle } from "./lib/hub";

afterEach(closeSockets);

type Pushed = { type: string; devices?: { id: string; online: boolean; disconnectedAt: string | null }[];
  event?: { device: string; type: string } };
const read = (got: string[]) => got.map((m) => JSON.parse(m) as Pushed);
const lastList = (got: string[], id: string) =>
  read(got).filter((m) => m.type === "devices").at(-1)?.devices?.find((d) => d.id === id);

it("sends the list on open, then on each connect and disconnect, with the log's entries", async () => {
  const token = await enrollDevice("pc-watched");
  const { ws, got } = await openSocket("/ws/watch");
  await settle();
  expect(read(got)[0].type).toBe("devices");
  expect(lastList(got, "pc-watched")?.online).toBe(false);

  const device = await connectDevice("pc-watched", token);
  await settle();
  expect(lastList(got, "pc-watched")?.online).toBe(true);
  expect(read(got).some((m) => m.event?.device === "pc-watched" && m.event.type === "connected")).toBe(true);

  const gone = nextMessage<Pushed>(ws, (m) => m.devices?.find((d) => d.id === "pc-watched")?.online === false);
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
  const { got } = await openSocket("/ws/watch");
  await SELF.fetch(`${HUB}/api/devices?id=pc-renamed`, { method: "PATCH", headers: asClient, body: '{"name":"Till 2"}' });
  await settle();
  expect(lastList(got, "pc-renamed")).toMatchObject({ name: "Till 2" });
});

it("passes nothing a watcher sends", async () => {
  const token = await enrollDevice("pc-quiet");
  const device = listen(await connectDevice("pc-quiet", token));
  const { ws } = await openSocket("/ws/watch");
  ws.send(JSON.stringify({ to: "device:pc-quiet", type: "offer", session: "w1" }));
  await settle();
  expect(device).toEqual([]);
  expect((await listDevice("pc-quiet"))?.online).toBe(true);
});
