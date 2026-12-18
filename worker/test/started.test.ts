// The hub logs its own start, with its version, after a deploy (a new version id) or when it holds
// no socket from before; a new instance of the same version that still has sockets (a wake from
// hibernation) logs nothing.
import { env, runInDurableObject } from "cloudflare:test";
import { afterEach, expect, it } from "vitest";
import { VERSION_KEY } from "../src/events/started";
import { Hub } from "../src/hub";
import { signedIn } from "./lib/access";
import { type Entry, eventsOf } from "./lib/hub";
import { connectDevice, enrollDevice, makeKey } from "./lib/keys";
import { asking, rejectAll } from "./lib/requests";

const starts = async () => (await eventsOf("")).filter((entry) => entry.type === "hub.started");

// A new instance on the hub's own storage and sockets, as the runtime makes one; `kept` stands for
// the version id an earlier deploy left in the hub's storage.
const startAgain = (kept?: string) => runInDurableObject(env.HUB.getByName("hub"), (_, state) => {
  if (kept) state.storage.kv.put(VERSION_KEY, kept);
  new Hub(state, env);
  return state.getWebSockets().length;
});

let device: WebSocket | undefined;
afterEach(() => {
  device?.accept();
  device?.close();
  device = undefined;
});

it("logs hub.started, by the hub, with its version, when it starts with no socket open", async () => {
  expect(await startAgain()).toBe(0);
  const [entry, ...earlier] = await starts();
  expect(earlier.length).toBeGreaterThan(0); // the first instance, started by this test's first call
  expect(entry).toMatchObject<Partial<Entry>>({ device: "", type: "hub.started", actor: "hub" });
  expect(entry.detail).toEqual({ version: env.VERSION.id });
});

it("logs nothing when a new instance of the same version still holds a socket", async () => {
  const before = (await starts()).length;
  device = await connectDevice("pc-started", await enrollDevice("pc-started"));
  expect(await startAgain()).toBe(1);
  expect(await starts()).toHaveLength(before);
});

it("logs hub.started after a deploy, which keeps the devices' sockets open", async () => {
  const before = (await starts()).length;
  device = await connectDevice("pc-deployed", await enrollDevice("pc-deployed"));
  expect(await startAgain("an earlier version")).toBe(1);
  const all = await starts();
  expect(all).toHaveLength(before + 1);
  expect(all[0].detail).toEqual({ version: env.VERSION.id });
  expect(await startAgain()).toBe(1); // the same version again: a wake, not a deploy
  expect(await starts()).toHaveLength(before + 1);
});

it("names no computer in hub.started, though a PC asking to join (also of no device) gave one", async () => {
  const pc = await asking(await makeKey(), "TILL-STARTED", "203.0.113.20");
  expect(await startAgain()).toBe(1);
  expect((await starts())[0].name).toBeNull();
  await rejectAll(await signedIn());
  pc.ws.close();
});
