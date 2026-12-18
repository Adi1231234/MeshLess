// How a device proves who it is on its own routes (GET /ws/device, POST /api/uninstalled): a
// signature of a fresh nonce by its device key.
import type { Registry } from "../registry";
import type { Nonces } from "./nonces";
import { AUTH_CONTEXT, readKeyAuth, signedBy } from "./sign";

export class SignIn {
  constructor(private devices: Registry, private nonces: Nonces) {}

  async isDevice(request: Request, id: string): Promise<boolean> {
    const key = this.devices.get(id)?.public_key;
    return typeof key === "string" && (await this.keyOf(request, id)) === key;
  }

  /** The key that signed this request for device `id` ("" when asking to join) with a nonce of
   *  the hub's that is now used; null when it was not so signed. */
  async keyOf(request: Request, id: string): Promise<string | null> {
    const auth = readKeyAuth(request);
    if (!auth) return null;
    const key = await signedBy(auth.key, auth.signature, [AUTH_CONTEXT, new URL(request.url).origin, id, auth.nonce]);
    return key !== null && (await this.nonces.use(auth.nonce)) ? key : null;
  }
}
