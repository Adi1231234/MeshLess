// A device as GET /api/devices lists it, and as the hub pushes it to the site (watch/).
import type { Device } from "./registry";

const isoTime = (time: number | null) => (time === null ? null : new Date(time).toISOString());

export function describe(d: Device, online: boolean) {
  return {
    id: d.id, name: d.name, online, state: d.state, stateAt: isoTime(d.state_at),
    connectedAt: isoTime(d.connected_at), disconnectedAt: isoTime(d.disconnected_at), version: d.version,
  };
}
