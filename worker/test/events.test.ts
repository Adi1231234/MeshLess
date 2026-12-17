// The event log: who changed which device, newest first, kept for 90 days.
import { env, runInDurableObject, SELF } from "cloudflare:test";
import { afterEach, expect, it } from "vitest";
import worker from "../src/index";
import { ACCESS, signedIn } from "./lib/access";
import { asClient, closeSockets, connectDevice, enrollDevice, eventsOf, HUB, listen, openSocket, settle } from "./lib/hub";

afterEach(closeSockets);

const ask = (path: string, init: RequestInit = {}) => SELF.fetch(`${HUB}${path}`, { headers: asClient, ...init });

it("logs a client's changes as the client token holder's, newest first", async () => {
  await enrollDevice("pc-log");
  await ask("/api/devices?id=pc-log", { method: "PATCH", body: '{"name":"Front till"}' });
  await ask("/api/devices/uninstall?id=pc-log", { method: "POST" });
  await ask("/api/devices/uninstall?id=pc-log", { method: "DELETE" });
  await ask("/api/devices?id=pc-log", { method: "DELETE" });
  const log = await eventsOf("pc-log");
  expect(log.map((e) => e.type)).toEqual(["deleted", "uninstall-cancelled", "uninstall-requested", "renamed", "enrolled"]);
  expect(log.every((e) => e.actor === "client" && e.device === "pc-log")).toBe(true);
  expect(log[3]).toMatchObject({ name: "Front till", detail: { from: "pc-log" } });
  expect(log[0].name).toBe("Front till"); // still named once off the list
});

it("logs the site's person by their Access email, whatever actor header the caller sent", async () => {
  const site = `https://${ACCESS.SITE_HOST}`;
  const token = await signedIn();
  await worker.fetch(new Request(`${site}/api/devices`, {
    method: "POST", headers: { "Cf-Access-Jwt-Assertion": token, Origin: site, "MeshLess-Actor": "someone" },
    body: JSON.stringify({ id: "pc-site", name: "pc-site" }),
  }), { ...env, ...ACCESS });
  await ask("/api/devices?id=pc-site", { method: "PATCH", headers: { ...asClient, "MeshLess-Actor": "someone" }, body: '{"name":"x"}' });
  const [renamed, enrolled] = await eventsOf("pc-site");
  expect(enrolled).toMatchObject({ type: "enrolled", actor: "person@example.com" });
  expect(renamed).toMatchObject({ type: "renamed", actor: "client" });
});

it("logs a session once, and what its device reports as done by the session's actor", async () => {
  const token = await enrollDevice("pc-session");
  const device = await connectDevice("pc-session", token);
  listen(device);
  const { ws } = await openSocket("/ws/client");
  for (const type of ["offer", "offer"]) ws.send(JSON.stringify({ to: "device:pc-session", type, session: "s-a" }));
  await settle();
  device.send(JSON.stringify({ to: "hub", type: "event", event: "command-run", session: "s-a", detail: { exit: 0 } }));
  device.send(JSON.stringify({ to: "hub", type: "event", event: "Bad Name" }));
  await settle();
  const [reported, session] = await eventsOf("pc-session");
  expect(session).toMatchObject({ type: "session", actor: "client", session: "s-a" });
  expect(reported).toMatchObject({ type: "device.command-run", actor: "client", session: "s-a", detail: { exit: 0 } });
  expect((await eventsOf("pc-session")).filter((e) => e.type === "session")).toHaveLength(1);
});

it("lists before an entry, up to a limit, and refuses a bad limit", async () => {
  await enrollDevice("pc-page");
  for (const name of ["a", "b", "c"]) await ask("/api/devices?id=pc-page", { method: "PATCH", body: JSON.stringify({ name }) });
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
  expect(await eventsOf("pc-old")).toHaveLength(0);
});
