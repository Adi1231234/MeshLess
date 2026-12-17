// Signaling between a client and a device: the hub only passes each JSON message on, tagged with
// its sender, and only from a client to a device or back.

/** Who sent a signaling message, as the hub tags its socket: "device:<id>" or "client:<uuid>". */
export type Peer = { id: string };

/** A signaling message between a client and a device. The hub adds `from` and routes on `to`. */
type Signal = { to: string; from?: string; type: string; session?: string; [key: string]: unknown };

export const sendJson = (ws: WebSocket, message: object) => ws.send(JSON.stringify(message));

/** Passes `message` from `ws` to the sockets tagged with its `to`; `find` gives a tag's sockets. */
export function relay(ws: WebSocket, message: string | ArrayBuffer, find: (tag: string) => WebSocket[]): void {
  const from = (ws.deserializeAttachment() as Peer).id;
  let signal: Signal;
  try {
    signal = JSON.parse(typeof message === "string" ? message : new TextDecoder().decode(message));
  } catch {
    return sendJson(ws, { type: "error", error: "not JSON" });
  }
  const allowed = from.startsWith("device:") ? "client:" : "device:"; // clients talk to devices only, and back
  const targets = signal.to?.startsWith(allowed) ? find(signal.to) : [];
  if (targets.length === 0) return sendJson(ws, { type: "error", error: "unreachable", to: signal.to, session: signal.session });
  for (const target of targets) sendJson(target, { ...signal, from });
}
