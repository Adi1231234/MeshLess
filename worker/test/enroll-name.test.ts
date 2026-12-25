// The name a PC is approved under: the id it makes, shown to the person before it is given, the PCs
// already here that go by it, and the id of a removed PC, which no other PC gets.
import { afterEach, beforeAll, expect, it } from "vitest";
import { fromSite, signedIn } from "./lib/access";
import { asClient, closeSockets, HUB } from "./lib/hub";
import { makeKey, type DeviceKey } from "./lib/keys";
import { answer, approve, asking, rejectAll, waitingList } from "./lib/requests";
import { SELF } from "cloudflare:test";

type Naming = { name: string; id: string; generic: boolean; numbered: boolean; shared: string[]; existing: object[] };

let person = "";
beforeAll(async () => { person = await signedIn(); });
afterEach(async () => { closeSockets(); await rejectAll(person); });

let host = 0;
/** The id of the request of a PC that asks, from an IP of its own. */
const requestOf = async (computer: string, k?: DeviceKey) =>
  (await asking(k ?? (await makeKey()), computer, `198.51.100.${++host}`)).got[0].request ?? "";
const preview = (request: string, name?: string) =>
  fromSite(person, `/api/enroll/name?id=${request}${name === undefined ? "" : `&name=${encodeURIComponent(name)}`}`);
const named = async (request: string, name?: string) => (await preview(request, name)).json<Naming>();
const remove = (id: string) => fromSite(person, `/api/devices?id=${id}`, { method: "DELETE" });

it("gives the id it showed for the name, and leaves the request waiting until it is approved", async () => {
  const request = await requestOf("WS");
  expect(await named(request)).toEqual({ name: "WS", id: "ws", generic: false, numbered: false, shared: [], existing: [] });
  expect(await named(request, " Sales Laptop ")).toMatchObject({ name: "Sales Laptop", id: "sales-laptop" });
  expect(await waitingList(person)).toHaveLength(1);
  const approved = await answer(person, "approve", request, { name: "Sales Laptop", deviceId: "sales-laptop" });
  expect(await approved.json()).toMatchObject({ id: "sales-laptop", name: "Sales Laptop" });
});

it("says that a name without Latin letters gives an id that does not tell it", async () => {
  const request = await requestOf("WS-HE");
  expect(await named(request, "קופה")).toMatchObject({ id: "pc", generic: true, existing: [] });
  expect(await named(request, "קופה 7")).toMatchObject({ id: "pc-7", generic: true });
});

it("refuses a name that is none, and a request that is gone", async () => {
  const request = await requestOf("WS-BAD");
  expect((await preview(request, " ")).status).toBe(400);
  expect((await answer(person, "approve", request, { name: " " })).status).toBe(400);
  expect((await preview("nope", "Desk")).status).toBe(404);
});

it("is for the site's person only", async () => {
  const request = await requestOf("WS-ONLY");
  const asMcp = await SELF.fetch(`${HUB}/api/enroll/name?id=${request}`, { headers: asClient });
  expect(asMcp.status).toBe(403);
});

it("warns of a PC that has the name or the Windows name, and approves only on a confirm", async () => {
  await approve(person, await requestOf("MODEL-X"), { name: "Reception" });
  const request = await requestOf("model-x");
  const byComputer = { id: "reception", name: "Reception", same: "computer" };
  expect((await named(request)).existing).toEqual([{ ...byComputer, same: "name" }]);
  expect((await named(request, "Store room")).existing).toEqual([byComputer]);
  expect(await named(request, "reception")).toMatchObject({ id: "reception-2", numbered: true, existing: [{ same: "name" }] });

  const body = { name: "Store room", deviceId: "store-room" };
  const unconfirmed = await answer(person, "approve", request, body);
  expect(unconfirmed.status).toBe(409);
  expect(await unconfirmed.json()).toEqual({ error: "confirm", shared: [], existing: [byComputer] });
  expect((await answer(person, "approve", request, { ...body, confirm: true })).status).toBe(200);
});

it("gives neither another id than the person saw nor one they did not see", async () => {
  const request = await requestOf("WS-SEEN");
  await approve(person, await requestOf("Kiosk"));
  const seen = await answer(person, "approve", request, { name: "Kiosk", deviceId: "kiosk", confirm: true });
  expect(seen.status).toBe(409);
  const unseen = await answer(person, "approve", request, { name: "Counter", confirm: true });
  expect(unseen.status).toBe(409);
  expect(await waitingList(person)).toHaveLength(1);
});

it("keeps a removed PC's id from any other PC, and gives it back to its own key", async () => {
  const k = await makeKey();
  await approve(person, await requestOf("Workshop", k));
  expect((await remove("workshop")).ok).toBe(true);
  const other = await requestOf("Workshop");
  expect(await named(other)).toMatchObject({ id: "workshop-2", numbered: true, existing: [] });
  const own = await requestOf("Workshop", k);
  expect(await named(own)).toMatchObject({ id: "workshop" });
});
