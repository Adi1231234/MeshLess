// A PC asking to join (GET /ws/enroll): it waits on its socket with no access to anything, the
// site lists it with what it said and where it came from, and it ends after 24 hours.
import { env, runDurableObjectAlarm, runInDurableObject, SELF } from "cloudflare:test";
import { afterEach, beforeAll, expect, it } from "vitest";
import { signedIn } from "./lib/access";
import { asClient, closeSockets, HUB, nextMessage, openSocket } from "./lib/hub";
import { askToJoin, closedWith, connectWithKey, keyHeader, makeKey } from "./lib/keys";
import { asking, enrollEvents, type Pushed, rejectAll, waitingList } from "./lib/requests";

let person = "";
beforeAll(async () => { person = await signedIn(); });
afterEach(async () => { closeSockets(); await rejectAll(person); });

it("waits, listed on the site with its details, its IP and its end", async () => {
  const pc = await asking(await makeKey(), "TILL-1", "203.0.113.10");
  const [pending] = pc.got;
  expect(pending).toMatchObject({ from: "hub", type: "pending" });
  const [listed] = await waitingList(person);
  expect(listed).toMatchObject({ id: pending.request, computer: "TILL-1", user: "SHOP\\cashier",
    windows: "Windows 11 Pro 24H2", version: "test", ip: "203.0.113.10", online: true, shared: [] });
  expect(Date.parse(listed.expiresAt) - Date.parse(listed.requestedAt)).toBe(24 * 60 * 60 * 1000);
  expect(await enrollEvents("enroll.requested", listed.id)).toMatchObject([{ device: "", actor: null, name: "TILL-1" }]);

  const { ws } = await openSocket("/ws/watch");
  const left = nextMessage<Pushed>(ws, (m) => m.requests?.some((r) => r.id === listed.id && !r.online) ?? false);
  pc.ws.close();
  await left;
  expect((await waitingList(person))[0]).toMatchObject({ id: listed.id, online: false });
});

it("lets a second ask with the same key take the first one's place", async () => {
  const k = await makeKey();
  const first = await asking(k, "TILL-2", "203.0.113.11");
  const firstClosed = closedWith(first.ws);
  const second = await asking(k, "TILL-2", "203.0.113.12");
  expect(await firstClosed).toMatchObject({ code: 4000 });
  expect(second.got[0].request).toBe(first.got[0].request);
  expect(await waitingList(person)).toMatchObject([{ id: first.got[0].request, ip: "203.0.113.12", online: true }]);
  expect(await enrollEvents("enroll.requested", first.got[0].request ?? "")).toHaveLength(1);
});

it("gives a waiting PC no access", async () => {
  const k = await makeKey();
  await asking(k, "TILL-3", "203.0.113.13");
  expect((await connectWithKey(k, "till-3")).status).toBe(401);
  const devices = await SELF.fetch(`${HUB}/api/devices`, { headers: await keyHeader(k, "") });
  expect(devices.status).toBe(401);
  expect((await SELF.fetch(`${HUB}/api/enroll`, { headers: asClient })).status).toBe(403);
  const approve = await SELF.fetch(`${HUB}/api/enroll/approve?id=x`, { method: "POST", headers: asClient });
  expect(approve.status).toBe(403);
});

it("refuses an ask that is not signed, or whose details do not fit", async () => {
  const unsigned = await SELF.fetch(`${HUB}/ws/enroll?computer=TILL`, { headers: { Upgrade: "websocket" } });
  expect(unsigned.status).toBe(401);
  const k = await makeKey();
  const noName = await SELF.fetch(`${HUB}/ws/enroll?computer=`, { headers: { Upgrade: "websocket", ...(await keyHeader(k, "")) } });
  expect(noName.status).toBe(400);
  const control = await SELF.fetch(`${HUB}/ws/enroll?computer=TILL&user=a%0Ab`, {
    headers: { Upgrade: "websocket", ...(await keyHeader(k, "")) },
  });
  expect(control.status).toBe(400);
});

it("takes 5 waiting from one IP", async () => {
  await Promise.all([1, 2, 3, 4, 5].map(async (n) => asking(await makeKey(), `SHOP-${n}`, "198.51.100.7")));
  const sixth = await askToJoin(await makeKey(), "SHOP-6", "198.51.100.7");
  expect(sixth.status).toBe(429);
  expect((await askToJoin(await makeKey(), "SHOP-6", "198.51.100.8")).status).toBe(101);
});

it("ends a request after 24 hours and tells its PC", async () => {
  const pc = await asking(await makeKey(), "TILL-OLD", "203.0.113.14");
  const id = pc.got[0].request ?? "";
  const closed = closedWith(pc.ws);
  const hub = env.HUB.getByName("hub");
  await runInDurableObject(hub, (_hub, state) => {
    state.storage.sql.exec("UPDATE enroll_requests SET expires_at = ? WHERE id = ?", Date.now() - 1, id);
  });
  expect(await runDurableObjectAlarm(hub)).toBe(true);
  expect(await closed).toMatchObject({ code: 4001 });
  expect(pc.got.at(-1)).toEqual({ from: "hub", type: "expired" });
  expect(await waitingList(person)).toEqual([]);
  expect(await enrollEvents("enroll.expired", id)).toMatchObject([{ actor: "hub", name: "TILL-OLD" }]);
});
