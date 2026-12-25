// A PC that only asks to join (docs/protocol.md, "Adding a PC by approval"), for the tests of the
// person's answer: a key and a socket, with no pipe behind them.
const base64url = (bytes: ArrayBuffer) => Buffer.from(bytes).toString("base64url");

/** Asks `hub` to join as `computer`; resolves once the request waits, with how to leave. */
export async function askToJoin(hub: string, computer: string): Promise<() => void> {
  const pair = await crypto.subtle.generateKey("Ed25519", true, ["sign", "verify"]) as CryptoKeyPair;
  const key = base64url(await crypto.subtle.exportKey("raw", pair.publicKey));
  const { nonce } = await (await fetch(`${hub}/api/challenge`)).json();
  const lines = ["meshless-device-auth-v1", hub, "", nonce].join("\n");
  const signature = base64url(await crypto.subtle.sign("Ed25519", pair.privateKey, Buffer.from(lines)));
  const query = new URLSearchParams({ computer, user: "SHOP\\cashier", windows: "Windows 11 Pro 24H2", v: "test" });
  const ws = new WebSocket(`${hub.replace("http", "ws")}/ws/enroll?${query}`, {
    headers: { Authorization: `Ed25519 ${key}.${nonce}.${signature}` },
  });
  await new Promise((resolve, reject) => Object.assign(ws, { onmessage: resolve, onerror: reject }));
  return () => ws.close();
}
