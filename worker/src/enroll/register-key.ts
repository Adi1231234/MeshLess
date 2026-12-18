// A device moves from its token to its own key, or changes its key, on its open socket:
// {"to": "hub", "type": "register-key", "key", "signature"}, the key's signature of the register
// lines (docs/protocol.md, "Moving a device with a token to its key"). From then on its token is
// refused and it signs in with the key.
import type { EventLog } from "../events/log";
import type { Registry } from "../registry";
import { HubError, toHub } from "../signal/protocol";
import { sendJson } from "../signal/relay";
import type { Sockets } from "../sockets";
import { REGISTER_CONTEXT, signedBy } from "./sign";

export class RegisterKey {
  constructor(private devices: Registry, private sockets: Sockets, private log: EventLog) {}

  /** False when `message` from device `id` on `ws` is no register-key; else it is answered. */
  async handled(ws: WebSocket, id: string, message: string | ArrayBuffer): Promise<boolean> {
    const value = toHub(message, "register-key");
    if (!value) return false;
    const key = await this.keyOf(id, value, this.sockets.note(ws).origin);
    const owner = key === null ? undefined : this.devices.byKey(key);
    if (key === null || (owner && owner.id !== id)) {
      sendJson(ws, { type: "error", error: HubError.badMessage });
      return true;
    }
    this.devices.setKey(id, key);
    this.log.record({ device: id, type: "key-registered" });
    sendJson(ws, { from: "hub", type: "key-registered" });
    return true;
  }

  // A socket opened before the hub kept its origin cannot register: the device opens a new one.
  private async keyOf(id: string, value: Record<string, unknown>, origin: string | undefined): Promise<string | null> {
    const { key, signature } = value;
    if (typeof key !== "string" || typeof signature !== "string" || origin === undefined) return null;
    return signedBy(key, signature, [REGISTER_CONTEXT, origin, id, key]);
  }
}
