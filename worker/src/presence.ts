// Devices coming and going: their sockets, when each connected and disconnected (registry.ts), the
// log entry for it (events/) and the site's open pages told (watch/).
import type { EventLog } from "./events/log";
import type { DeviceLinks } from "./links";
import type { Registry } from "./registry";
import { CloseCode } from "./signal/protocol";
import { sendJson } from "./signal/relay";
import { DEVICE, type Sockets } from "./sockets";
import type { Watchers } from "./watch/watch";

export class Presence implements DeviceLinks {
  constructor(private sockets: Sockets, private devices: Registry, private log: EventLog, private watchers: Watchers) {}

  /** The hub starts. A device's socket outlives its code (a deploy, a wake from hibernation) but not
   *  a restart by Cloudflare, which cuts every socket and tells no one: a device that was connected
   *  and has no socket now went away. One with a socket has connected, though a hub from before
   *  connected_at was kept did not record it. */
  started(): void {
    for (const { id, connected_at, disconnected_at } of this.devices.all()) {
      if (this.sockets.any(`${DEVICE}${id}`)) this.devices.hasConnected(id);
      else if ((connected_at ?? 0) > (disconnected_at ?? 0)) this.devices.disconnected(id);
    }
  }

  send(id: string, message: object): void {
    this.sockets.device(id).forEach((ws) => sendJson(ws, message));
  }

  close(id: string, reason: string): void {
    if (this.sockets.endDevice(id, CloseCode.ended, reason) > 0) this.disconnected(id, CloseCode.ended, reason);
  }

  /** A device whose key was checked connects, running `version`; an older socket of it ends. */
  connect(id: string, version: string | null): Response {
    const replaced = this.sockets.endDevice(id, CloseCode.replaced, "replaced by a newer connection") > 0;
    const { response } = this.sockets.accept(`${DEVICE}${id}`);
    this.devices.connected(id, version);
    this.log.record({ device: id, type: "connected", detail: replaced ? { version, replaced } : { version } });
    this.watchers.changed();
    return response;
  }

  /** A socket's peer closed it, or its connection dropped (1006). */
  closed(ws: WebSocket, code: number, reason: string): void {
    const tag = this.sockets.tag(ws);
    if (!tag.startsWith(DEVICE) || this.sockets.note(ws).ended) return; // the hub ended it and said so
    const id = tag.slice(DEVICE.length);
    if (this.sockets.device(id).some((other) => other !== ws)) return; // a newer connection took over
    this.disconnected(id, code, reason);
  }

  private disconnected(id: string, code: number, reason: string): void {
    this.devices.disconnected(id);
    this.log.record({ device: id, type: "disconnected", detail: { code, reason } });
    this.watchers.changed();
  }
}
