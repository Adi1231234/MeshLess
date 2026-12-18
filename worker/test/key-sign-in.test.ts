// Signing in with a device key (docs/protocol.md): a fresh nonce of the hub's, signed for this hub
// and this id by the device's own key, works once; nothing else signs a device in.
import { env, runInDurableObject, SELF } from "cloudflare:test";
import { expect, it } from "vitest";
import { Nonces } from "../src/enroll/nonces";
import { HUB } from "./lib/hub";
import { challenge, connectWithKey, enrollDevice, keyHeader, makeKey } from "./lib/keys";

const statusOf = async (reply: Promise<Response>) => {
  const response = await reply;
  response.webSocket?.accept();
  response.webSocket?.close();
  return response.status;
};

const connectWith = (id: string, headers: Record<string, string>) =>
  SELF.fetch(`${HUB}/ws/device?id=${id}&v=test`, { headers: { Upgrade: "websocket", ...headers } });

it("signs a device in with its key, and with nothing else", async () => {
  const k = await enrollDevice("pc-keyed-in");
  expect(await statusOf(connectWithKey(k, "pc-keyed-in"))).toBe(101);
  expect(await statusOf(connectWith("pc-keyed-in", {}))).toBe(401);
  expect(await statusOf(connectWith("pc-keyed-in", { Authorization: "Bearer test-client-token" }))).toBe(401);
});

it("refuses another key, another signer, another hub, another id and a nonce not the hub's", async () => {
  const k = await enrollDevice("pc-keyed");
  const other = await makeKey();
  expect(await statusOf(connectWithKey(other, "pc-keyed"))).toBe(401);
  expect(await statusOf(connectWithKey(k, "pc-keyed", { signer: other }))).toBe(401);
  expect(await statusOf(connectWithKey(k, "pc-keyed", { origin: "https://elsewhere.example.net" }))).toBe(401);
  expect(await statusOf(connectWithKey(k, "pc-keyed", { nonce: "AAAA" }))).toBe(401);
  const nonce = await challenge();
  const forged = `${nonce.slice(0, 5)}${nonce[5] === "A" ? "B" : "A"}${nonce.slice(6)}`;
  expect(await statusOf(connectWithKey(k, "pc-keyed", { nonce: forged }))).toBe(401);
  expect(await statusOf(connectWith("pc-keyed", await keyHeader(k, "pc-other")))).toBe(401);
});

it("takes a nonce once", async () => {
  const k = await enrollDevice("pc-replayed");
  const nonce = await challenge();
  expect(await statusOf(connectWithKey(k, "pc-replayed", { nonce }))).toBe(101);
  expect(await statusOf(connectWithKey(k, "pc-replayed", { nonce }))).toBe(401);
});

it("refuses a nonce that has ended", async () => {
  await runInDurableObject(env.HUB.getByName("hub"), async (_hub, state) => {
    const nonces = new Nonces(state);
    expect(await nonces.use(await nonces.issue(Date.now() - 61_000))).toBe(false);
    const fresh = await nonces.issue();
    expect(await nonces.use(fresh)).toBe(true);
    expect(await nonces.use(fresh)).toBe(false);
  });
});

it("refuses the key of a PC uninstalled at the PC itself", async () => {
  const k = await enrollDevice("pc-uninstalled");
  const left = await SELF.fetch(`${HUB}/api/uninstalled?id=pc-uninstalled`, {
    method: "POST", headers: await keyHeader(k, "pc-uninstalled"),
  });
  expect(await left.json()).toEqual({ id: "pc-uninstalled", removed: false });
  expect(await statusOf(connectWithKey(k, "pc-uninstalled"))).toBe(401);
});
