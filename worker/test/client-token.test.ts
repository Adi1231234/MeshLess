// What the client token (the MCP, `MeshLess-pipe forward`) may do at the hub: read the list and the
// log and reach the devices. Managing the devices takes a person signed in on the site.
import { SELF } from "cloudflare:test";
import { beforeAll, expect, it } from "vitest";
import { fromSite, signedIn } from "./lib/access";
import { asClient, eventsOf, HUB, listDevice, listen } from "./lib/hub";
import { connectDevice, enrollDevice } from "./lib/keys";

let person = "";
beforeAll(async () => { person = await signedIn(); });

const asToken = (path: string, init: RequestInit = {}) => SELF.fetch(`${HUB}${path}`, { headers: asClient, ...init });

const CHANGES = [
  ["renaming", "PATCH", "/api/devices", '{"name":"Till"}'],
  ["an uninstall", "POST", "/api/devices/uninstall", undefined],
  ["cancelling an uninstall", "DELETE", "/api/devices/uninstall", undefined],
  ["deleting", "DELETE", "/api/devices", undefined],
] as const;

it("refuses every change of a device, which stays as it is and hears nothing", async () => {
  const heard = listen(await connectDevice("pc-kept", await enrollDevice("pc-kept")));
  const [before, log] = [await listDevice("pc-kept"), await eventsOf("pc-kept")];
  for (const [what, method, path, body] of CHANGES) {
    const refused = await asToken(`${path}?id=pc-kept`, { method, body });
    expect(refused.status, what).toBe(403);
    await refused.text();
  }
  expect(await listDevice("pc-kept")).toEqual(before);
  expect(await eventsOf("pc-kept")).toEqual(log);
  expect(heard).toEqual([]);
});

it("takes the same changes from a person on the site", async () => {
  await enrollDevice("pc-managed");
  for (const [what, method, path, body] of CHANGES) {
    expect((await fromSite(person, `${path}?id=pc-managed`, { method, body })).status, what).toBe(200);
  }
  expect(await listDevice("pc-managed")).toBeUndefined();
});

it("still answers what a client reads", async () => {
  await enrollDevice("pc-read");
  expect((await asToken("/api/devices")).status).toBe(200);
  expect((await asToken("/api/events?id=pc-read")).status).toBe(200);
  expect((await asToken("/api/ice")).status).toBe(200);
  expect((await asToken("/api/devices/connected?id=pc-read&wait=0")).status).toBe(204);
});
