// Signaling between a client and a device: the hub only passes each message on, tagged with its
// sender, and only from a client to a device or back.
import { HubError, readSignal, type Signal } from "./protocol";

export const sendJson = (ws: WebSocket, message: object) => ws.send(JSON.stringify(message));

/** Passes `message` from `ws`, whose tag is `from` ("device:<id>" or "client:<uuid>"), to the
 *  sockets tagged with its `to`; `find` gives a tag's sockets. The message as passed on, or null
 *  when it was not. */
export function relay(ws: WebSocket, from: string, message: string | ArrayBuffer,
  find: (tag: string) => WebSocket[]): Signal | null {
  const read = readSignal(typeof message === "string" ? message : new TextDecoder().decode(message));
  if ("refused" in read) {
    sendJson(ws, { type: "error", error: read.refused });
    return null;
  }
  const { signal } = read;
  const allowed = from.startsWith("device:") ? "client:" : "device:"; // clients talk to devices only, and back
  const targets = signal.to.startsWith(allowed) ? find(signal.to) : [];
  if (targets.length === 0) {
    sendJson(ws, { type: "error", error: HubError.unreachable, to: signal.to, session: signal.session });
    return null;
  }
  const sent = { ...signal, from };
  for (const target of targets) sendJson(target, sent);
  return sent;
}
