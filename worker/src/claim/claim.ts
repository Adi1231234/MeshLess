// The site's installer carries a one-time code, never the PC's token: Windows PowerShell writes a
// script it deems suspicious, whole, into its event log (event 4104, on by default), which every
// person signed in at the PC can read, and the installer is such a script. On the PC the installer
// trades the code for the token (POST /api/devices/claim). The code works until the PC first
// connects, and for a day at most; each trade makes a new token, so running the file again after a
// failed install works.
import { bearer, newToken, sameDigest, sha256 } from "../auth";
import type { DeviceLinks } from "../links";
import { enroll } from "../manage/manage";
import type { Registry } from "../registry";
import { reply } from "../reply";
import type { Body } from "../request";

export const CODE_LIFETIME_MS = 24 * 60 * 60 * 1000;

/** Adds a PC under a free id made from its name, with a code for its installer instead of a token. */
export async function enrollWithCode(devices: Registry, links: DeviceLinks, body: Body): Promise<Response> {
  const enrolled = await enroll(devices, links, { name: body.name });
  if (!enrolled.ok) return enrolled;
  const { id, name } = await enrolled.json<{ id: string; name: string }>();
  const code = newToken();
  devices.setClaim(id, await sha256(code), Date.now() + CODE_LIFETIME_MS);
  return Response.json({ id, name, code });
}

/** The device's token, for its installer's code (in `Authorization: Bearer`) while that code works. */
export async function claim(devices: Registry, request: Request, id: string): Promise<Response> {
  const device = devices.get(id);
  if (!device?.claim_hash || (device.claim_until ?? 0) <= Date.now() ||
    !sameDigest(await sha256(bearer(request) ?? ""), device.claim_hash)) return reply.unauthorized();
  const token = newToken();
  devices.setToken(id, await sha256(token));
  return Response.json({ id, token });
}
