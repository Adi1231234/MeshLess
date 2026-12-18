// A device's report of something only it sees (a command run, a file sent), for the hub's event
// log: {"to": "hub", "type": "event", "event": "<name>", "session"?, "detail"?}. The hub keeps it
// as type "device.<name>" (docs/protocol.md). No device sends one yet.
import { isObject, toHub } from "./protocol";

/** The largest `detail` kept, as JSON. */
const MAX_DETAIL = 2000;

export type DeviceEvent = { event: string; session: string | null; detail: object | null };

/** The report a message is, or null when it is not one (a signaling message, or a bad report). */
export function readDeviceEvent(message: string | ArrayBuffer): DeviceEvent | null {
  const value = toHub(message, "event");
  if (!value) return null;
  const { event, session = null, detail = null } = value;
  if (typeof event !== "string" || !/^[a-z][a-z0-9-]{0,31}$/.test(event)) return null;
  if (session !== null && typeof session !== "string") return null;
  if (detail !== null && !(isObject(detail) && JSON.stringify(detail).length <= MAX_DETAIL)) return null;
  return { event, session, detail };
}
