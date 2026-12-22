// Puts devices back from a copy kept outside Cloudflare (docs/recovery.md), so the same PCs connect
// again with the keys they have. Each key it adds is trusted from then on, as when a PC is
// approved, so index.ts lets only a person on the site ask for it.
import type { EventLog } from "../events/log";
import type { Registry } from "../registry";
import { reply } from "../reply";
import type { Body } from "../request";
import { readCopy } from "./copy";

/** Adds the copy's devices the hub does not have, and changes none it has. The whole copy is
 *  refused when any of it cannot be read. */
export function restore(devices: Registry, log: EventLog, body: Body, actor: string | null): Response {
  const copy = readCopy(body.devices);
  if (!copy) return reply.badRequest("devices: not a copy of the hub's devices");
  const answer = { restored: [] as string[], present: [] as string[], conflicts: [] as string[] };
  for (const kept of copy) {
    const same = devices.get(kept.id);
    if (same && same.public_key === kept.public_key) answer.present.push(kept.id);
    else if (same || (kept.public_key !== null && devices.byKey(kept.public_key))) answer.conflicts.push(kept.id);
    else {
      devices.putKept(kept);
      log.record({ device: kept.id, type: "restored", actor, name: kept.name });
      answer.restored.push(kept.id);
    }
  }
  return Response.json(answer);
}
