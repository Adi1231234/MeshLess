// Signing in with a device key (docs/protocol.md): a fresh nonce of the hub's, signed for this hub
// and this id by the device's own key, works once; a device that moved to its key has no token.
import { env, runInDurableObject, SELF } from "cloudflare:test";
import { expect, it } from "vitest";
import { Nonces } from "../src/enroll/nonces";
import { connectDevice, enrollDevice, eventsOf, HUB, listen, settle } from "./lib/hub";
import { challenge, connectWithKey, type DeviceKey, keyHeader, makeKey, signLines } from "./lib/keys";

/** Device `id`, enrolled with a token, then moved to key `k` over its socket, signed by `signer`. */
async function moveToKey(id: string, k: DeviceKey, signer = k) {
  const token = await enrollDevice(id);
  const ws = await connectDevice(id, token);
  const got = listen(ws);
  const signature = await signLines(signer, ["meshless-device-register-v1", HUB, id, k.key]);
  ws.send(JSON.stringify({ to: "hub", type: "register-key", key: k.key, signature }));
  await settle();
  ws.close();
  return { token, got: got.map((m) => JSON.parse(m) as { type: string; error?: string }) };
}

const statusOf = async (reply: Promise<Response>) => {
  const response = await reply;
  response.webSocket?.accept();
  response.webSocket?.close();
  return response.status;
};

it("moves a device from its token to its key, and refuses the token from then on", async () => {
  const k = await makeKey();
  const { token, got } = await moveToKey("pc-moved", k);
  expect(got).toContainEqual({ from: "hub", type: "key-registered" });
  await expect(connectDevice("pc-moved", token)).rejects.toThrow("401");
  expect(await statusOf(connectWithKey(k, "pc-moved"))).toBe(101);
  expect((await eventsOf("pc-moved")).some((e) => e.type === "key-registered")).toBe(true);
});

it("keeps the token when the key did not sign its own registration", async () => {
  const k = await makeKey();
  const { token, got } = await moveToKey("pc-unmoved", k, await makeKey());
  expect(got).toContainEqual({ type: "error", error: "bad message" });
  expect(await statusOf(connectWithKey(k, "pc-unmoved"))).toBe(401);
  (await connectDevice("pc-unmoved", token)).accept();
});

it("refuses another key, another signer, another hub, another id and a nonce not the hub's", async () => {
  const k = await makeKey();
  const other = await makeKey();
  await moveToKey("pc-keyed", k);
  expect(await statusOf(connectWithKey(other, "pc-keyed"))).toBe(401);
  expect(await statusOf(connectWithKey(k, "pc-keyed", { signer: other }))).toBe(401);
  expect(await statusOf(connectWithKey(k, "pc-keyed", { origin: "https://elsewhere.example.net" }))).toBe(401);
  expect(await statusOf(connectWithKey(k, "pc-keyed", { nonce: "AAAA" }))).toBe(401);
  const nonce = await challenge();
  const forged = `${nonce.slice(0, 5)}${nonce[5] === "A" ? "B" : "A"}${nonce.slice(6)}`;
  expect(await statusOf(connectWithKey(k, "pc-keyed", { nonce: forged }))).toBe(401);
  const forAnother = await keyHeader(k, "pc-other");
  const socket = SELF.fetch(`${HUB}/ws/device?id=pc-keyed&v=test`, { headers: { Upgrade: "websocket", ...forAnother } });
  expect(await statusOf(socket)).toBe(401);
});

it("takes a nonce once", async () => {
  const k = await makeKey();
  await moveToKey("pc-replayed", k);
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

it("refuses a key for a device that has only a token", async () => {
  await enrollDevice("pc-token-only");
  expect(await statusOf(connectWithKey(await makeKey(), "pc-token-only"))).toBe(401);
});

it("gives a device with a key a token again when it is enrolled again", async () => {
  const k = await makeKey();
  await moveToKey("pc-again", k);
  const token = await enrollDevice("pc-again");
  expect(await statusOf(connectWithKey(k, "pc-again"))).toBe(401);
  (await connectDevice("pc-again", token)).accept();
});
