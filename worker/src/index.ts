// meshless hub: introduces peers, never carries their data.
//   /ws/device?id=<id>  a device's own WebSocket (device token, checked by the hub)
//   /ws/client          a client's signaling WebSocket   (client token)
//   /api/devices        GET: devices and who is online; POST {id, name}: enroll, returns its token
//   /api/ice            the STUN (and TURN, when configured) servers peers should use
//   /api/vnc            the password the PCs' VNC servers take (install/vnc.ps1)
// Anything else is a file of the web page (site/), served before this code runs.
import { isClient } from "./auth";
import type { Env } from "./env";
import { iceServers } from "./ice";

export { Hub } from "./hub";

const isUpgrade = (request: Request) => request.headers.get("Upgrade")?.toLowerCase() === "websocket";

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    const hub = env.HUB.get(env.HUB.idFromName("hub"));
    if (pathname === "/ws/device" && isUpgrade(request)) return hub.fetch(request);
    if (!(await isClient(request, env))) return new Response("unauthorized", { status: 401 });
    if (pathname === "/ws/client" && isUpgrade(request)) return hub.fetch(request);
    if (pathname === "/api/devices") return hub.fetch(request);
    if (pathname === "/api/ice") return Response.json(await iceServers(env));
    if (pathname === "/api/vnc") return Response.json({ password: env.VNC_PASSWORD ?? null });
    return new Response("not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
