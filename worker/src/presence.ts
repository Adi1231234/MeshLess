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

  send(id: string, message: object): void {
    this.sockets.device(id).forEach((ws) => sendJson(ws, message));
  }

  close(id: string, reason: string): void {
    if (this.sockets.endDevice(id, CloseCode.ended, reason) > 0) this.disconnected(id, CloseCode.ended, reason);
  }

  /** A device whose token or key was checked connects to the hub at `origin`, running `version`; an
   *  older socket of it ends. */
  connect(id: string, version: string | null, origin: string): Response {
    const replaced = this.sockets.endDevice(id, CloseCode.replaced, "replaced by a newer connection") > 0;
    const { response } = this.sockets.accept(`${DEVICE}${id}`, { origin });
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
