// The site's answer to a PC asking to join: approving makes the device, bound to the PC's key, and
// rejecting forgets the request; the PC hears it at once, and so do the site's open pages. Two
// waiting under one name or from one IP need a plain confirm.
import { afterEach, beforeAll, expect, it } from "vitest";
import { signedIn } from "./lib/access";
import { closeSockets, listDevice, openSocket, settle } from "./lib/hub";
import { closedWith, connectWithKey, makeKey } from "./lib/keys";
import { answer, asking, enrollEvents, rejectAll, waitingList } from "./lib/requests";

let person = "";
beforeAll(async () => { person = await signedIn(); });
afterEach(async () => { closeSockets(); await rejectAll(person); });

type Pushed = { type: string; requests?: { id: string; online: boolean }[] };

it("approves a PC: the device is made with its key, and the PC and the site hear it", async () => {
  const watch = await openSocket("/ws/watch");
  const k = await makeKey();
  const pc = await asking(k, "Front-Desk", "203.0.113.20");
  const request = pc.got[0].request ?? "";
  const closed = closedWith(pc.ws);
  const approved = await answer(person, "approve", request, { name: "Front desk" });
  expect(approved.status).toBe(200);
  expect(await approved.json()).toMatchObject({ id: "front-desk", name: "Front desk" });
  expect(pc.got.at(-1)).toEqual({ from: "hub", type: "approved", id: "front-desk" });
  expect(await closed).toMatchObject({ code: 1000 });
  expect(await waitingList(person)).toEqual([]);
  expect(await enrollEvents("enroll.approved", request))
    .toMatchObject([{ device: "front-desk", actor: "person@example.com", name: "Front-Desk" }]);

  const pushed = watch.got.map((m) => JSON.parse(m) as Pushed).filter((m) => m.type === "enroll");
  expect(pushed[0].requests).toEqual([]);
  expect(pushed.some((m) => m.requests?.some((r) => r.id === request && r.online))).toBe(true);
  expect(pushed.at(-1)?.requests).toEqual([]);

  const socket = await connectWithKey(k, "front-desk");
  expect(socket.status).toBe(101);
  socket.webSocket?.accept();
  await settle();
  expect((await listDevice("front-desk"))?.online).toBe(true);
  socket.webSocket?.close();
});

it("tells a PC whose key is already a device's its id at once", async () => {
  const k = await makeKey();
  const first = await asking(k, "Back-Office", "203.0.113.21");
  await answer(person, "approve", first.got[0].request ?? "");
  const again = await asking(k, "Back-Office", "203.0.113.21");
  expect(again.got).toEqual([{ from: "hub", type: "approved", id: "back-office" }]);
  expect(await waitingList(person)).toEqual([]);
});

it("rejects a PC: the request is gone and the PC told", async () => {
  const k = await makeKey();
  const pc = await asking(k, "Stranger", "203.0.113.22");
  const request = pc.got[0].request ?? "";
  const closed = closedWith(pc.ws);
  const rejected = await answer(person, "reject", request);
  expect(await rejected.json()).toEqual({ id: request, rejected: true });
  expect(pc.got.at(-1)).toEqual({ from: "hub", type: "rejected" });
  expect(await closed).toMatchObject({ code: 4001 });
  expect(await waitingList(person)).toEqual([]);
  expect((await answer(person, "reject", request)).status).toBe(404);
  expect((await answer(person, "approve", request)).status).toBe(404);
  expect(await enrollEvents("enroll.rejected", request)).toMatchObject([{ device: "", actor: "person@example.com" }]);
  expect((await connectWithKey(k, "stranger")).status).toBe(401);
});

it("asks for a confirm before approving one of two under one name", async () => {
  const one = await asking(await makeKey(), "TILL", "203.0.113.30");
  const two = await asking(await makeKey(), "till", "203.0.113.31");
  expect((await waitingList(person)).map((r) => r.shared)).toEqual([["computer"], ["computer"]]);

  const unconfirmed = await answer(person, "approve", one.got[0].request ?? "");
  expect(unconfirmed.status).toBe(409);
  expect(await unconfirmed.json()).toEqual({ error: "confirm", shared: ["computer"] });
  const confirmed = await answer(person, "approve", one.got[0].request ?? "", { confirm: true });
  expect(await confirmed.json()).toMatchObject({ id: "till" });
  expect(await waitingList(person)).toMatchObject([{ id: two.got[0].request, shared: [] }]);
  const second = await answer(person, "approve", two.got[0].request ?? "");
  expect(await second.json()).toMatchObject({ id: "till-2" });
});

it("asks for a confirm when two wait from one IP", async () => {
  await asking(await makeKey(), "Kitchen", "203.0.113.40");
  await asking(await makeKey(), "Storage", "203.0.113.40");
  expect((await waitingList(person)).map((r) => r.shared)).toEqual([["ip"], ["ip"]]);
});
