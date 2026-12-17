// Signaling between a client and a device: the hub only passes each message on, tagged with its
// sender, and only from a client to a device or back.
import { HubError, readSignal } from "./protocol";

export const sendJson = (ws: WebSocket, message: object) => ws.send(JSON.stringify(message));

/** Passes `message` from `ws`, whose tag is `from` ("device:<id>" or "client:<uuid>"), to the
 *  sockets tagged with its `to`; `find` gives a tag's sockets. */
export function relay(ws: WebSocket, from: string, message: string | ArrayBuffer, find: (tag: string) => WebSocket[]): void {
  const read = readSignal(typeof message === "string" ? message : new TextDecoder().decode(message));
  if ("refused" in read) return sendJson(ws, { type: "error", error: read.refused });
  const { signal } = read;
  const allowed = from.startsWith("device:") ? "client:" : "device:"; // clients talk to devices only, and back
  const targets = signal.to.startsWith(allowed) ? find(signal.to) : [];
  if (targets.length === 0) {
    return sendJson(ws, { type: "error", error: HubError.unreachable, to: signal.to, session: signal.session });
  }
  for (const target of targets) sendJson(target, { ...signal, from });
}
