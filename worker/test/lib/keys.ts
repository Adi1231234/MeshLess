// A PC's device key in the hub's tests: an Ed25519 key pair, the header that signs a request with
// it (docs/protocol.md, "Signing in with the key"), a device on the list with it, and a PC asking
// to join with it.
import { env, runInDurableObject, SELF } from "cloudflare:test";
import { Registry } from "../../src/registry";
import { HUB } from "./hub";

export type DeviceKey = { pair: CryptoKeyPair; key: string };

const base64url = (bytes: ArrayBuffer) => new Uint8Array(bytes).toBase64({ alphabet: "base64url", omitPadding: true });

export async function makeKey(): Promise<DeviceKey> {
  const pair = (await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"])) as CryptoKeyPair;
  return { pair, key: base64url((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer) };
}

/** `k`'s signature of `lines`, joined by LF. */
export async function signLines(k: DeviceKey, lines: string[]): Promise<string> {
  return base64url(await crypto.subtle.sign("Ed25519", k.pair.privateKey, new TextEncoder().encode(lines.join("\n"))));
}

export async function challenge(): Promise<string> {
  return (await (await SELF.fetch(`${HUB}/api/challenge`)).json<{ nonce: string }>()).nonce;
}

type Signing = { signer?: DeviceKey; origin?: string; nonce?: string };

/** The header for device `id` ("" when asking to join) with `k`'s key, signed by `signer` (`k`
 *  itself unless a test wants a wrong one) for `origin` with `nonce` (a new one by default). */
export async function keyHeader(k: DeviceKey, id: string, s: Signing = {}): Promise<{ Authorization: string }> {
  const nonce = s.nonce ?? (await challenge());
  const signature = await signLines(s.signer ?? k, ["meshless-device-auth-v1", s.origin ?? HUB, id, nonce]);
  return { Authorization: `Ed25519 ${k.key}.${nonce}.${signature}` };
}

/** Device `id`'s socket, signed in with `k` (or how the hub refused it). */
export async function connectWithKey(k: DeviceKey, id: string, s: Signing = {}): Promise<Response> {
  return SELF.fetch(`${HUB}/ws/device?id=${id}&v=test`, { headers: { Upgrade: "websocket", ...(await keyHeader(k, id, s)) } });
}

/** Device `id` on the hub's list with a new key of its own, as an approved PC is. */
export async function enrollDevice(id: string): Promise<DeviceKey> {
  const k = await makeKey();
  await runInDurableObject(env.HUB.getByName("hub"), (_, state) => new Registry(state.storage.sql).putWithKey(id, id, k.key));
  return k;
}

/** The test's end of a new socket of device `id`; not accepted, so it never answers the hub. */
export async function connectDevice(id: string, k: DeviceKey): Promise<WebSocket> {
  const reply = await connectWithKey(k, id);
  if (!reply.webSocket) throw new Error(`device socket refused: ${reply.status}`);
  return reply.webSocket;
}

/** A PC with key `k` asking to join from `ip` as `computer`. */
export async function askToJoin(k: DeviceKey, computer: string, ip: string): Promise<Response> {
  const query = new URLSearchParams({ computer, user: "SHOP\\cashier", windows: "Windows 11 Pro 24H2", v: "test" });
  return SELF.fetch(`${HUB}/ws/enroll?${query}`, {
    headers: { Upgrade: "websocket", "CF-Connecting-IP": ip, ...(await keyHeader(k, "")) },
  });
}

/** How `ws`, already accepted, is closed. */
export function closedWith(ws: WebSocket): Promise<{ code: number; reason: string }> {
  return new Promise((resolve) => ws.addEventListener("close", (e) => resolve({ code: e.code, reason: e.reason })));
}
