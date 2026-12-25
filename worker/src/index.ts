// MeshLess hub: introduces peers, never carries their data. It answers on two addresses:
// - the site's address (SITE_HOST): the web page and its API, for people signed in through
//   Cloudflare Access (see access.ts);
// - its own address: PCs, each signing in with its device key, and programs (the MCP,
//   `MeshLess-pipe forward`) with the client token.
// README.md lists the routes; anything else on the site's address is a file of the web page (site/).
import { isSite, signedInAs } from "./access";
import { MCP, withActor } from "./actor";
import { isClient } from "./auth";
import type { Env } from "./env";
import { iceServers } from "./ice/servers";
import { installer } from "./installer/installer";
import { reply } from "./reply";
import { isUpgrade } from "./request";
import { siteFile } from "./site/files";
import { isFromSite } from "./site/same-origin";

export { Hub } from "./hub";

// What a client reads; changing any of it (PATCH, DELETE) is a person's.
const HUB_ROUTES = ["/api/devices", "/api/devices/connected", "/api/events"];
const HUB_SOCKETS = ["/ws/client", "/ws/watch"];
// What a person signed in on the site does, and never the client token: letting PCs join (enroll/),
// putting devices back from a copy (restore/), and uninstalling.
const PERSON_ROUTES = [
  "/api/enroll", "/api/enroll/name", "/api/enroll/approve", "/api/enroll/reject",
  "/api/devices/restore", "/api/devices/uninstall",
];

const isForPerson = (pathname: string, method: string) =>
  PERSON_ROUTES.includes(pathname) || (HUB_ROUTES.includes(pathname) && method !== "GET");

/** What a client may reach, once it is known to be one; `actor` is who asked (actor.ts). */
async function clientRoute(request: Request, actor: string, env: Env, hub: DurableObjectStub): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (HUB_SOCKETS.includes(pathname) && isUpgrade(request)) return hub.fetch(withActor(request, actor));
  if (HUB_ROUTES.includes(pathname)) return hub.fetch(withActor(request, actor));
  if (pathname === "/api/installer" && request.method === "POST") return installer(env);
  if (pathname === "/api/ice") return Response.json(await iceServers(env));
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const hub = env.HUB.getByName("hub");
    if (isSite(url, env)) {
      const person = await signedInAs(request, env);
      if (person === null) return reply.unauthorized();
      if (!isFromSite(request, url)) return reply.crossSite();
      if (isForPerson(url.pathname, request.method)) return hub.fetch(withActor(request, person));
      return (await clientRoute(request, person, env, hub)) ?? siteFile(request, env);
    }
    // A device's own routes, checked by the hub against its device key.
    const byDevice = () => hub.fetch(withActor(request, null));
    if (url.pathname === "/ws/device" && isUpgrade(request)) return byDevice();
    if (url.pathname === "/api/uninstalled" && request.method === "POST") return byDevice();
    // A PC signing in with its key, or asking to join with it (enroll/).
    if (url.pathname === "/api/challenge" && request.method === "GET") return byDevice();
    if (url.pathname === "/ws/enroll" && isUpgrade(request)) return byDevice();
    if (isForPerson(url.pathname, request.method)) return reply.siteOnly();
    if (!(await isClient(request, env))) return reply.unauthorized();
    return (await clientRoute(request, MCP, env, hub)) ?? reply.noRoute();
  },
} satisfies ExportedHandler<Env>;
