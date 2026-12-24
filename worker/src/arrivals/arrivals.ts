// A client that needs a device to connect (a PC coming back after its update restarted the
// service) asks once, GET /api/devices/connected, and the hub holds that request open until the
// device connects or `wait` passes: the client is told the moment it happens instead of asking
// again and again. The held request keeps the hub awake, so the waiters live in memory. A client's
// message to a device that has just dropped waits the same way (`back`).
import type { Device, Registry } from "../registry";
import { reply } from "../reply";

/** The longest a request may be held, in seconds. */
const MAX_WAIT_SECONDS = 600;
const DEFAULT_WAIT_SECONDS = 60;
/** How long after it went away a device may still be on its way back: 12 s was the longest of the
 *  113 drops that ended with code 1006 (docs/findings.md), and a client gives up 20 s after its
 *  offer (docs/protocol.md). */
const RETURN_SECONDS = 15;

export class Arrivals {
  private waiting = new Map<string, Set<() => void>>();

  constructor(private devices: Registry, private describe: (device: Device) => object) {}

  /** The device once it has connected after `after` (an ISO time; default now), at once when it
   *  already has; 204 when `wait` seconds pass first. */
  async request(id: string, url: URL): Promise<Response> {
    const since = url.searchParams.get("after");
    const after = since === null ? Date.now() : Date.parse(since);
    const wait = Number(url.searchParams.get("wait") ?? DEFAULT_WAIT_SECONDS);
    if (Number.isNaN(after)) return reply.badRequest("after: not an ISO time");
    if (!(wait >= 0 && wait <= MAX_WAIT_SECONDS)) return reply.badRequest(`wait: 0 to ${MAX_WAIT_SECONDS} seconds`);
    const device = this.devices.get(id);
    if (!device) return reply.notFound();
    if ((device.connected_at ?? 0) <= after && !(await this.next(id, wait))) return new Response(null, { status: 204 });
    const now = this.devices.get(id);
    return now ? Response.json(this.describe(now)) : reply.notFound();
  }

  /** Waits for `id`, which is not connected, to come back; not at all when it has been away for
   *  longer than a dropped device takes. */
  async back(id: string): Promise<void> {
    const left = (this.devices.get(id)?.disconnected_at ?? 0) / 1000 + RETURN_SECONDS - Date.now() / 1000;
    if (left > 0) await this.next(id, left);
  }

  /** A device has just connected (its record already says so): every wait for it ends. */
  connected(id: string): void {
    for (const answer of this.waiting.get(id) ?? []) answer();
  }

  /** True once `id` connects, false after `seconds`. */
  private next(id: string, seconds: number): Promise<boolean> {
    const waiters = this.waiting.get(id) ?? new Set();
    this.waiting.set(id, waiters);
    return new Promise((resolve) => {
      const end = (connected: boolean) => {
        clearTimeout(timer);
        waiters.delete(onConnect);
        if (waiters.size === 0 && this.waiting.get(id) === waiters) this.waiting.delete(id);
        resolve(connected);
      };
      const onConnect = () => end(true);
      const timer = setTimeout(() => end(false), seconds * 1000);
      waiters.add(onConnect);
    });
  }
}
