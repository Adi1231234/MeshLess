// The hub logs its own start, with its version, when it holds no socket from before; a new
// instance that still has sockets (a wake from hibernation) logs nothing.
import { env, runInDurableObject } from "cloudflare:test";
import { expect, it } from "vitest";
import { Hub } from "../src/hub";
import { connectDevice, enrollDevice, type Entry, eventsOf } from "./lib/hub";

const starts = async () => (await eventsOf("")).filter((entry) => entry.type === "hub.started");

// A new instance on the hub's own storage and sockets, as the runtime makes one.
const startAgain = () => runInDurableObject(env.HUB.getByName("hub"), (_, state) => {
  new Hub(state, env);
  return state.getWebSockets().length;
});

it("logs hub.started, by the hub, with its version, when it starts with no socket open", async () => {
  expect(await startAgain()).toBe(0);
  const [entry, ...earlier] = await starts();
  expect(earlier.length).toBeGreaterThan(0); // the first instance, started by this test's first call
  expect(entry).toMatchObject<Partial<Entry>>({ device: "", type: "hub.started", actor: "hub" });
  expect(entry.detail).toEqual({ version: env.VERSION.id });
});

it("logs nothing when the new instance still holds a socket", async () => {
  const before = (await starts()).length;
  const device = await connectDevice("pc-started", await enrollDevice("pc-started"));
  expect(await startAgain()).toBe(1);
  expect(await starts()).toHaveLength(before);
  device.accept();
  device.close();
});
