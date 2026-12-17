// What the hub's tests share: its address, a client's token, and a device enrolled and connected.
import { SELF } from "cloudflare:test";

export const HUB = "https://hub.example.workers.dev";
export const asClient = { Authorization: "Bearer test-client-token" };

export const settle = () => new Promise((resolve) => setTimeout(resolve, 100));

export async function enrollDevice(id: string): Promise<string> {
  const made = await SELF.fetch(`${HUB}/api/devices`, {
    method: "POST", headers: asClient, body: JSON.stringify({ id, name: id }),
  });
  return (await made.json<{ token: string }>()).token;
}

/** The test's end of a new device socket; not accepted, so it never answers the hub. */
export async function connectDevice(id: string, token: string): Promise<WebSocket> {
  const reply = await SELF.fetch(`${HUB}/ws/device?id=${id}&v=test`, {
    headers: { Upgrade: "websocket", Authorization: `Bearer ${token}` },
  });
  if (!reply.webSocket) throw new Error(`device socket refused: ${reply.status}`);
  return reply.webSocket;
}

/** Accepts a socket's test end and collects the messages it gets. */
export function listen(ws: WebSocket): string[] {
  const got: string[] = [];
  ws.accept();
  ws.addEventListener("message", (event) => got.push(String(event.data)));
  return got;
}

export async function listDevice(id: string): Promise<{ online: boolean } | undefined> {
  const list = await (await SELF.fetch(`${HUB}/api/devices`, { headers: asClient })).json<{ id: string; online: boolean }[]>();
  return list.find((device) => device.id === id);
}
