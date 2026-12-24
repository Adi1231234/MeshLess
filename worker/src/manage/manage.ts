// Renaming devices, for a person on the site.
import type { Registry } from "../registry";
import { reply } from "../reply";
import type { Body } from "../request";
import { cleanName, MAX_NAME } from "./names";

export function rename(devices: Registry, id: string, body: Body): Response {
  const name = cleanName(body.name);
  if (name === null) return reply.badRequest(`name: 1-${MAX_NAME} characters`);
  return devices.rename(id, name) ? Response.json({ id, name }) : reply.notFound();
}
