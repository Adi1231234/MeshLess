// Removing a PC from the site uninstalls MeshLess from it (state "removing" until done): the hub
// tells the PC at once when it is connected, or the moment it next connects. Whoever uninstalls (the site's request or someone at
// the PC), the PC reports it before it goes, with its own token (POST /api/uninstalled):
// - asked for by the site: the record goes, and with it the token;
// - done at the PC: the record stays, marked uninstalled with the time, and its token is revoked,
//   so the site still shows the PC until someone deletes it from the list (DELETE /api/devices).
import type { DeviceLinks } from "../links";
import type { Registry } from "../registry";
import { reply } from "../reply";
import type { Signal } from "../signal/protocol";

export class Uninstall {
  constructor(private devices: Registry, private links: DeviceLinks) {}

  request(id: string): Response {
    const device = this.devices.get(id);
    if (!device) return reply.notFound();
    if (device.state === "uninstalled") return reply.conflict("already uninstalled: delete it from the list");
    this.devices.setState(id, "removing");
    this.tell(id);
    return Response.json({ id, state: "removing" });
  }

  cancel(id: string): Response {
    if (this.devices.get(id)?.state !== "removing") return reply.conflict("no removal is pending");
    this.devices.setState(id, null);
    return Response.json({ id, state: null });
  }

  /** A device has just connected: a removal that waited for it goes out now. */
  connected(id: string): void {
    if (this.devices.get(id)?.state === "removing") this.tell(id);
  }

  /** The device reports that MeshLess is being uninstalled from it (its token already checked). */
  uninstalled(id: string): Response {
    const asked = this.devices.get(id)?.state === "removing";
    if (asked) this.devices.delete(id);
    else this.devices.markUninstalled(id);
    this.links.close(id, "uninstalled");
    return Response.json({ id, removed: asked });
  }

  // `from: "hub"`: a client's message always carries the client's own `from`, so a device can
  // tell the hub's word from a client's.
  private tell(id: string): void {
    this.links.send(id, { type: "uninstall", from: "hub" } satisfies Omit<Signal, "to">);
  }
}
