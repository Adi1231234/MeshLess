// The event log: who changed which device, newest first, kept for 90 days.
import { env, runInDurableObject, SELF } from "cloudflare:test";
import { afterEach, beforeAll, expect, it } from "vitest";
import { fromSite, signedIn } from "./lib/access";
import { asClient, closeSockets, eventsOf, heard, HUB, listen, openSocket } from "./lib/hub";
import { connectDevice, enrollDevice } from "./lib/keys";

let token = "";
beforeAll(async () => { token = await signedIn(); });
afterEach(closeSockets);

const ask = (path: string) => SELF.fetch(`${HUB}${path}`, { headers: asClient });
const change = (path: string, init: RequestInit) => fromSite(token, path, init);

it("logs a person's changes by their Access email, newest first, whatever actor header they sent", async () => {
  await enrollDevice("pc-log");
  await change("/api/devices?id=pc-log", { method: "PATCH", headers: { "MeshLess-Actor": "someone" }, body: '{"name":"Front till"}' });
  await change("/api/devices/uninstall?id=pc-log", { method: "POST" });
  await change("/api/devices/uninstall?id=pc-log", { method: "DELETE" });
  await change("/api/devices?id=pc-log", { method: "DELETE" });
  const log = await eventsOf("pc-log");
  expect(log.map((e) => e.type)).toEqual(["deleted", "uninstall-cancelled", "uninstall-requested", "renamed"]);
  expect(log.every((e) => e.actor === "person@example.com" && e.device === "pc-log")).toBe(true);
  expect(log[3]).toMatchObject({ name: "Front till", detail: { from: "pc-log" } });
  expect(log[0].name).toBe("Front till"); // still named once off the list
});

it("logs a session once, and what its device reports as done by the session's actor", async () => {
  const device = await connectDevice("pc-session", await enrollDevice("pc-session"));
  const got = listen(device);
  const watch = await openSocket("/ws/watch");
  const { ws } = await openSocket("/ws/client");
  for (const type of ["offer", "offer"]) ws.send(JSON.stringify({ to: "device:pc-session", type, session: "s-a" }));
  await heard({ ws: device, got }, () => got.length === 2);
  device.send(JSON.stringify({ to: "hub", type: "event", event: "Bad Name" }));
  device.send(JSON.stringify({ to: "hub", type: "event", event: "command-run", session: "s-a", detail: { exit: 0 } }));
  await heard<{ event?: { type: string } }>(watch, (m) => m.event?.type === "device.command-run");
  const [reported, session] = await eventsOf("pc-session");
  expect(session).toMatchObject({ type: "session", actor: "mcp", session: "s-a" });
  expect(reported).toMatchObject({ type: "device.command-run", actor: "mcp", session: "s-a", detail: { exit: 0 } });
  expect((await eventsOf("pc-session")).filter((e) => e.type === "session")).toHaveLength(1);
});

it("keeps the channel an offer names, and lists the device's report of what opened instead of the session", async () => {
  const device = await connectDevice("pc-opened", await enrollDevice("pc-opened"));
  const got = listen(device);
  const watch = await openSocket("/ws/watch");
  const { ws, got: answers } = await openSocket("/ws/client");
  const offer = (session: string, channel: string) =>
    ws.send(JSON.stringify({ to: "device:pc-opened", type: "offer", session, channel }));
  offer("s-long", "x".repeat(33));
  await heard<{ error?: string }>({ ws, got: answers }, (m) => m.error === "bad message");
  offer("s-files", "files");
  offer("s-screen", "screen");
  offer("s-shell", "shell");
  offer("s-failed", "screen");
  await heard({ ws: device, got }, () => got.length === 4);
  const reports = [["s-screen", "screen-opened"], ["s-shell", "shell-opened"]];
  for (const [session, event] of reports) device.send(JSON.stringify({ to: "hub", type: "event", event, session }));
  await heard<{ event?: { type: string } }>(watch, (m) => m.event?.type === "device.shell-opened");
  const all = await eventsOf("pc-opened");
  const sessions = all.filter((e) => e.type === "session" || e.type.startsWith("device."));
  expect(sessions.map((e) => [e.type, e.session, e.actor, e.detail])).toEqual([
    ["device.shell-opened", "s-shell", "mcp", null],
    ["device.screen-opened", "s-screen", "mcp", null],
    ["session", "s-failed", "mcp", { channel: "screen" }],
    ["session", "s-files", "mcp", { channel: "files" }],
  ]);
});

it("lists before an entry, up to a limit, and refuses a bad limit", async () => {
  await enrollDevice("pc-page");
  for (const name of ["a", "b", "c"]) await change("/api/devices?id=pc-page", { method: "PATCH", body: JSON.stringify({ name }) });
  const all = await eventsOf("pc-page");
  const page = await (await ask(`/api/events?id=pc-page&before=${all[0].id}&limit=2`)).json<{ id: number }[]>();
  expect(page.map((e) => e.id)).toEqual([all[1].id, all[2].id]);
  expect((await ask("/api/events?limit=0")).status).toBe(400);
  expect((await ask("/api/events?limit=201")).status).toBe(400);
  expect((await ask("/api/events?before=x")).status).toBe(400);
});

it("drops entries older than 90 days", async () => {
  const old = Date.now() - 91 * 24 * 60 * 60 * 1000;
  await runInDurableObject(env.HUB.getByName("hub"), (_, state) => {
    state.storage.sql.exec("INSERT INTO events (at, device, type) VALUES (?, 'pc-old', 'connected')", old);
  });
  expect(await eventsOf("pc-old")).toHaveLength(1);
  await enrollDevice("pc-new");
  await change("/api/devices?id=pc-new", { method: "PATCH", body: '{"name":"New"}' });
  expect(await eventsOf("pc-old")).toHaveLength(0);
});
