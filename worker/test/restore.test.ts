// POST /api/devices/restore: the hub lost its devices, and a person on the site puts them back from
// a copy (tools/backup); the same PCs connect with the keys they have.
import { env, runInDurableObject, SELF } from "cloudflare:test";
import { beforeAll, beforeEach, expect, it } from "vitest";
import { fromSite, SITE, signedIn } from "./lib/access";
import { asClient, eventsOf, HUB, listDevice } from "./lib/hub";
import { connectWithKey, enrollDevice, makeKey } from "./lib/keys";

const PATH = "/api/devices/restore";
const sqlOnHub = <T>(run: (sql: SqlStorage) => T) =>
  runInDurableObject(env.HUB.getByName("hub"), (_, state) => run(state.storage.sql));
const loseDevices = () => sqlOnHub((sql) => { sql.exec("DELETE FROM devices"); });

/** What tools/backup reads of the hub's exported database. */
const takeCopy = () => sqlOnHub((sql) => sql.exec("SELECT id, name, public_key, state, state_at FROM devices").toArray());

let person = "";
beforeAll(async () => { person = await signedIn(); });
beforeEach(loseDevices);

const restore = (devices: unknown, headers: Record<string, string> = {}) =>
  fromSite(person, PATH, { method: "POST", body: JSON.stringify({ devices }), headers });
const kept = (id: string, public_key: string | null, more: object = {}) =>
  ({ id, name: id, public_key, state: null, state_at: null, ...more });

it("a PC the hub lost connects again with its own key once restored", async () => {
  const k = await enrollDevice("till-1");
  const copy = await takeCopy();
  await loseDevices();
  expect((await connectWithKey(k, "till-1")).status).toBe(401);

  const restored = await restore(copy);
  expect(await restored.json()).toEqual({ restored: ["till-1"], present: [], conflicts: [] });
  const socket = await connectWithKey(k, "till-1");
  expect(socket.status).toBe(101);
  expect((await listDevice("till-1"))?.online).toBe(true);
  expect((await eventsOf("till-1")).at(-1)).toMatchObject({ type: "restored", actor: "person@example.com", name: "till-1" });
  expect(await (await restore(copy)).json()).toEqual({ restored: [], present: ["till-1"], conflicts: [] });
});

it("is a site person's alone: neither the client token nor another site can add keys", async () => {
  const body = JSON.stringify({ devices: [kept("till-2", (await makeKey()).key)] });
  const direct = (headers: Record<string, string>) => SELF.fetch(`${HUB}${PATH}`, { method: "POST", body, headers });
  expect((await direct(asClient)).status).toBe(403);
  expect((await direct({})).status).toBe(403);
  const elsewhere = await fromSite(person, PATH, { method: "POST", body, headers: { Origin: "https://other.example.com" } });
  expect(elsewhere.status).toBe(403);
  const nobody = await fromSite("", PATH, { method: "POST", body, headers: { Origin: SITE } });
  expect(nobody.status).toBe(401);
  expect(await listDevice("till-2")).toBeUndefined();
});

it("changes no device the hub has: another key under its id, or its key under another id", async () => {
  const k = await enrollDevice("till-3");
  const other = (await makeKey()).key;
  const answer = await restore([kept("till-3", other), kept("till-4", k.key), kept("till-5", other)]);
  expect(await answer.json()).toEqual({ restored: ["till-5"], present: [], conflicts: ["till-3", "till-4"] });
  expect((await connectWithKey(k, "till-3")).status).toBe(101);
});

it("drops a removal that was waiting, and keeps a PC uninstalled at the PC itself as such", async () => {
  await restore([kept("till-6", (await makeKey()).key, { state: "removing", state_at: 5 }),
    kept("till-7", null, { state: "uninstalled", state_at: 7 })]);
  const rows = await takeCopy();
  expect(rows.map(({ id, state, state_at }) => [id, state, state_at])).toEqual([["till-6", null, null], ["till-7", "uninstalled", 7]]);
});

it("refuses a whole copy when any of it cannot be read", async () => {
  const { key } = await makeKey();
  const good = kept("till-8", key);
  for (const bad of [null, "till", kept("a b", key), kept("x", "short"), kept("x", `${key}=`), kept("x", null),
    kept("x", key, { name: " padded" }), kept("x", key, { state: "other" }), kept("x", null, { state: "uninstalled" })]) {
    expect((await restore([good, bad])).status, JSON.stringify(bad)).toBe(400);
  }
  for (const none of [undefined, [], {}]) expect((await restore(none)).status).toBe(400);
  expect(await takeCopy()).toEqual([]);
});
