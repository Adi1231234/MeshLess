// The hub's own entry when a new instance of it starts holding no socket from before: after a
// deploy or a restart of Cloudflare's runtime, which close every socket, or after it was unloaded
// with none open. A wake from hibernation keeps its sockets and logs nothing. Without this entry a
// restart shows only as devices that connected again, with no disconnect before.
import type { EventLog } from "./log";

/** The actor of the hub's own entries. */
export const HUB_ACTOR = "hub";

export function recordStart(ctx: DurableObjectState, log: EventLog, version: string): void {
  if (ctx.getWebSockets().length > 0) return;
  log.record({ device: "", type: "hub.started", actor: HUB_ACTOR, detail: { version } });
}
