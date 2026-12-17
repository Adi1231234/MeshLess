// MeshLess hub: introduces peers, never carries their data. It answers on two addresses:
// - the site's address (SITE_HOST): the web page and its API, for people signed in through
//   Cloudflare Access (see access.ts);
// - its own address: PCs and programs (the MCP, `MeshLess-pipe forward`), each with its token.
// Routes:
//   /ws/device?id=<id>  a device's own WebSocket (device token, checked by the hub; own address)
//   /ws/client          a client's signaling WebSocket
//   /api/devices        GET: devices, who is online, and any removal state; POST {id, name}: enroll,
//                       returns its token (without an id, a free one is made from the name);
//                       PATCH ?id=<id> {name}: rename; DELETE ?id=<id>: remove it from the list
//   /api/devices/uninstall?id=<id>  POST: uninstall MeshLess from the PC; DELETE: cancel while pending
//   /api/installer      POST {name}: add a PC and get its one-file installer (installer/)
//   /api/uninstalled?id=<id>  POST, with the device's own token: MeshLess is leaving this PC
//   /api/ice            the STUN (and TURN, when configured) servers peers should use
// Anything else on the site's address is a file of the web page (site/).
import { isSignedIn, isSite } from "./access";
import { isClient } from "./auth";
import type { Env } from "./env";
import { iceServers } from "./ice";
import { installer } from "./installer/installer";

export { Hub } from "./hub";

const isUpgrade = (request: Request) => request.headers.get("Upgrade")?.toLowerCase() === "websocket";
const unauthorized = () => new Response("unauthorized", { status: 401 });

/** What a client may reach, once it is known to be one. */
async function clientRoute(request: Request, env: Env, hub: DurableObjectStub): Promise<Response | null> {
  const { pathname } = new URL(request.url);
  if (pathname === "/ws/client" && isUpgrade(request)) return hub.fetch(request);
  if (pathname === "/api/devices" || pathname === "/api/devices/uninstall") return hub.fetch(request);
  if (pathname === "/api/installer" && request.method === "POST") return installer(request, env, hub);
  if (pathname === "/api/ice") return Response.json(await iceServers(env));
  return null;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const hub = env.HUB.get(env.HUB.idFromName("hub"));
    if (isSite(url, env)) {
      if (!(await isSignedIn(request, env))) return unauthorized();
      return (await clientRoute(request, env, hub)) ?? env.ASSETS.fetch(request);
    }
    // A device's own routes, checked by the hub against its device token.
    if (url.pathname === "/ws/device" && isUpgrade(request)) return hub.fetch(request);
    if (url.pathname === "/api/uninstalled" && request.method === "POST") return hub.fetch(request);
    if (!(await isClient(request, env))) return unauthorized();
    return (await clientRoute(request, env, hub)) ?? new Response("not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
