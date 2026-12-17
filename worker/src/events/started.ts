// The hub's own entry when a new instance of it starts: after a deploy, or with no socket kept from
// before (a restart of Cloudflare's runtime that closed them, or after it was unloaded with none
// open). A deploy keeps the devices' sockets open, so the hub tells one by its version id, which it
// keeps in its storage. A wake from hibernation keeps both its sockets and its version and logs
// nothing; so does a restart that keeps the sockets, which nothing tells apart from a wake.
import type { EventLog } from "./log";

/** The actor of the hub's own entries. */
export const HUB_ACTOR = "hub";

/** The storage key of the version id the hub last started with. */
export const VERSION_KEY = "started.version";

export function recordStart(ctx: DurableObjectState, log: EventLog, version: string): void {
  const kept = ctx.storage.kv.get<string>(VERSION_KEY);
  if (kept === version && ctx.getWebSockets().length > 0) return;
  ctx.storage.kv.put(VERSION_KEY, version);
  log.record({ device: "", type: "hub.started", actor: HUB_ACTOR, detail: { version } });
}
