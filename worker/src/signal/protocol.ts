// The hub's side of the signaling protocol (docs/protocol.md): what a message holds, the errors
// the hub answers with, and the codes it closes a socket with. The pipe's own copy of the
// message is pipe/internal/hub/message.go (Message).

/** The messages a client and a device pass to each other through the hub. */
const RELAYED = ["offer", "answer", "candidate", "error"] as const;

/** One signaling message. The hub routes on `to` and sets `from` itself: the sender's tag,
 *  "device:<id>" or "client:<uuid>", or "hub" for its own word to a device. */
export type Signal = {
  to: string;
  from?: string;
  type: (typeof RELAYED)[number] | "uninstall";
  session?: string;
  channel?: string;
  sdp?: { type: string; sdp: string };
  candidate?: object;
  ice?: object[];
  error?: string;
};

/** The `error` of the hub's own error message. */
export const HubError = {
  notJson: "not JSON",
  badMessage: "bad message",
  unreachable: "unreachable",
} as const;

/** The codes the hub closes a socket with. */
export const CloseCode = {
  /** The same device connected again; this older socket is no longer used. */
  replaced: 4000,
  /** The device is off the list or uninstalled, its request to join ended, or the client token that
   *  opened a client's or a watcher's socket is no longer the hub's. */
  ended: 4001,
  /** The device stopped pinging, so its line is dead; one that still hears this connects again at once. */
  silent: 4002,
} as const;

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A device's message to the hub itself, `{"to": "hub", "type": <type>, ...}`; null for any other. */
export function toHub(message: string | ArrayBuffer, type: string): Record<string, unknown> | null {
  let value: unknown;
  try {
    value = JSON.parse(typeof message === "string" ? message : new TextDecoder().decode(message));
  } catch {
    return null;
  }
  return isObject(value) && value.to === "hub" && value.type === type ? value : null;
}

/** Longer than any label of a data channel (docs/protocol.md, "Data channels"). */
const MAX_LABEL = 32;

const FIELD_CHECKS: Record<string, (value: unknown) => boolean> = {
  to: (v) => typeof v === "string",
  type: (v) => RELAYED.includes(v as (typeof RELAYED)[number]),
  session: (v) => typeof v === "string",
  channel: (v) => typeof v === "string" && v.length <= MAX_LABEL,
  sdp: (v) => isObject(v) && typeof v.type === "string" && typeof v.sdp === "string",
  candidate: isObject,
  ice: (v) => Array.isArray(v) && v.every(isObject),
  error: (v) => typeof v === "string",
};
const REQUIRED = ["to", "type"];

/** The message as sent, its known fields only; or why it is refused (a HubError). */
export function readSignal(text: string): { signal: Signal } | { refused: string } {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { refused: HubError.notJson };
  }
  if (!isObject(value)) return { refused: HubError.notJson };
  const fields = Object.entries(value).filter(([name]) => Object.hasOwn(FIELD_CHECKS, name));
  const valid = fields.every(([name, field]) => FIELD_CHECKS[name](field));
  const complete = REQUIRED.every((name) => Object.hasOwn(value, name));
  return valid && complete ? { signal: Object.fromEntries(fields) as Signal } : { refused: HubError.badMessage };
}
