// The site's installer carries a one-time code, never the PC's token: Windows PowerShell writes a
// script it deems suspicious, whole, into its event log (event 4104, on by default), which every
// person signed in at the PC can read, and the installer is such a script. On the PC the installer
// trades the code for the token (POST /api/devices/claim). The code works once: anyone who can
// read that log can read it too, so a code that kept working would hand them the PC's token after
// an install that failed, or replace it. It also stops at a day. The installer keeps the token in
// pipe.json, which only administrators can read, so running the file again after a failure uses
// that instead (install/from-site.ps1).
import { bearer, newToken, sha256 } from "../auth";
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

/** The device's token, for its installer's code (in `Authorization: Bearer`): once, before the code expires. */
export async function claim(devices: Registry, request: Request, id: string): Promise<Response> {
  const codeHash = await sha256(bearer(request) ?? "");
  const token = newToken();
  if (!devices.redeemClaim(id, codeHash, await sha256(token), Date.now())) return reply.unauthorized();
  return Response.json({ id, token });
}
