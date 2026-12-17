// MeshLess hub: introduces peers, never carries their data. It answers on two addresses:
// - the site's address (SITE_HOST): the web page and its API, for people signed in through
//   Cloudflare Access (see access.ts);
// - its own address: PCs and programs (the MCP, `MeshLess-pipe forward`), each with its token.
// README.md lists the routes; anything else on the site's address is a file of the web page (site/).
import { isSignedIn, isSite } from "./access";
import { isClient } from "./auth";
import type { Env } from "./env";
import { iceServers } from "./ice/servers";
import { installer } from "./installer/installer";
import { reply } from "./reply";
import { isUpgrade } from "./request";
import { siteFile } from "./site/files";
import { isFromSite } from "./site/same-origin";

export { Hub } from "./hub";

const DEVICE_ROUTES = ["/api/devices", "/api/devices/uninstall", "/api/devices/connected"];

/** What a client may reach, once it is known to be one. */
async function clientRoute(request: Request, env: Env, hub: DurableObjectStub): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (pathname === "/ws/client" && isUpgrade(request)) return hub.fetch(request);
  if (DEVICE_ROUTES.includes(pathname)) return hub.fetch(request);
  if (pathname === "/api/installer" && request.method === "POST") return installer(request, env, hub);
  if (pathname === "/api/ice") return Response.json(await iceServers(env));
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const hub = env.HUB.getByName("hub");
    if (isSite(url, env)) {
      if (!(await isSignedIn(request, env))) return reply.unauthorized();
      if (!isFromSite(request, url)) return reply.crossSite();
      return (await clientRoute(request, env, hub)) ?? siteFile(request, env);
    }
    // A device's own routes, checked by the hub against its device token (or its installer's code).
    if (url.pathname === "/ws/device" && isUpgrade(request)) return hub.fetch(request);
    if (url.pathname === "/api/uninstalled" && request.method === "POST") return hub.fetch(request);
    // A new PC's installer, with its one-time code (claim/claim.ts).
    if (url.pathname === "/api/devices/claim" && request.method === "POST") return hub.fetch(request);
    if (!(await isClient(request, env))) return reply.unauthorized();
    return (await clientRoute(request, env, hub)) ?? reply.noRoute();
  },
} satisfies ExportedHandler<Env>;
