// The log entry a route that changed a device leaves (docs/protocol.md lists the types), made
// from the route's own answer and the device's record from before the change.
import type { Device } from "../registry";
import type { LogEntry } from "./log";

const ROUTE_EVENTS: Record<string, string> = {
  "POST /api/devices": "enrolled",
  "POST /api/installer": "enrolled",
  "POST /api/devices/claim": "claimed",
  "PATCH /api/devices": "renamed",
  "DELETE /api/devices": "deleted",
  "POST /api/devices/uninstall": "uninstall-requested",
  "DELETE /api/devices/uninstall": "uninstall-cancelled",
  "POST /api/uninstalled": "uninstalled",
};

type Answer = { id: string; name?: string; removed?: boolean };

const DETAILS: Record<string, (answer: Answer, before: Device | undefined) => object | null> = {
  renamed: (_, before) => ({ from: before?.name ?? null }),
  uninstalled: (answer) => ({ removed: answer.removed === true }),
};

/** The entry for `route` ("<method> <path>") having answered `response`; null for a route that
 *  changes nothing or did not succeed. */
export async function changeEntry(route: string, response: Response, before: Device | undefined,
  actor: string | null): Promise<LogEntry | null> {
  const type = ROUTE_EVENTS[route];
  if (!type || !response.ok) return null;
  const answer = await response.clone().json<Answer>();
  return {
    device: answer.id, type, actor, name: answer.name ?? before?.name ?? null,
    detail: DETAILS[type]?.(answer, before) ?? null,
  };
}
