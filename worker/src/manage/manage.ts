// Adding, re-enrolling and renaming devices, for the site and for client programs.
import { newToken, sha256 } from "../auth";
import type { DeviceLinks } from "../links";
import type { Registry } from "../registry";
import { reply } from "../reply";
import { cleanName, freeId, isId, MAX_NAME } from "./names";

export type Body = { id?: unknown; name?: unknown };

const badName = () => reply.badRequest(`name: 1-${MAX_NAME} characters`);

/** Add a device, or give an existing one a new token: the old one stops working, and a connection
 *  made with it is closed. Without an id, a new device gets a free id made from its name. */
export async function enroll(devices: Registry, links: DeviceLinks, body: Body): Promise<Response> {
  const name = cleanName(body.name || body.id);
  if (name === null) return badName();
  const id = typeof body.id === "string"
    ? body.id.trim().toLowerCase()
    : freeId(name, (taken) => devices.get(taken) !== undefined);
  if (!isId(id)) return reply.badRequest("id: 1-63 of a-z 0-9 -");
  const token = newToken();
  devices.put(id, name, await sha256(token));
  links.close(id, "enrolled again with a new token");
  return Response.json({ id, name, token });
}

export function rename(devices: Registry, id: string, body: Body): Response {
  const name = cleanName(body.name);
  if (name === null) return badName();
  return devices.rename(id, name) ? Response.json({ id, name }) : reply.notFound();
}
