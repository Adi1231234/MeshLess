// The one Durable Object: every device keeps a hibernating WebSocket here, clients connect when
// they need a device, and the hub only passes signaling messages between them. A socket's tag
// ("device:<id>" or "client:<uuid>") is who it is; it lasts through hibernation with the socket.
import { DurableObject } from "cloudflare:workers";
import { Arrivals } from "./arrivals/arrivals";
import { bearer, sameDigest, sha256 } from "./auth";
import { claim, enrollWithCode } from "./claim/claim";
import type { Env } from "./env";
import type { DeviceLinks } from "./links";
import { enroll, rename } from "./manage/manage";
import { type Device, Registry } from "./registry";
import { reply } from "./reply";
import { readBody } from "./request";
import { CloseCode } from "./signal/protocol";
import { relay, sendJson } from "./signal/relay";
import { Uninstall } from "./uninstall/uninstall";

const DEVICE = "device:";
const isoTime = (time: number | null) => (time === null ? null : new Date(time).toISOString());
// The version a device says it runs (`/ws/device?v=0.8.4`); anything else is not kept.
const versionOf = (url: URL) => url.searchParams.get("v")?.match(/^[\w.+-]{1,32}$/)?.[0] ?? null;

export class Hub extends DurableObject<Env> {
  private devices: Registry;
  private links: DeviceLinks = {
    send: (id, message) => this.sockets(id).forEach((ws) => sendJson(ws, message)),
    close: (id, reason) => this.sockets(id).forEach((ws) => ws.close(CloseCode.ended, reason)),
  };
  private uninstall: Uninstall;
  private arrivals: Arrivals;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.devices = new Registry(ctx.storage.sql);
    this.uninstall = new Uninstall(this.devices, this.links);
    this.arrivals = new Arrivals(this.devices, (d) => this.describe(d));
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); // keepalives never wake it
    this.recordOpenSockets();
  }

  // A device's socket outlives the hub's code (a deploy, a wake from hibernation), so one accepted
  // before the hub kept connected_at has no time in its record although its device has connected.
  private recordOpenSockets(): void {
    for (const ws of this.ctx.getWebSockets()) {
      const tag = this.tag(ws);
      if (tag.startsWith(DEVICE)) this.devices.hasConnected(tag.slice(DEVICE.length));
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const id = url.searchParams.get("id") ?? "";
    switch (`${request.method} ${url.pathname}`) {
      case "GET /ws/device": return this.acceptDevice(request, id, versionOf(url));
      case "GET /ws/client": return this.accept(`client:${crypto.randomUUID()}`);
      case "GET /api/devices": return Response.json(this.devices.all().map((d) => this.describe(d)));
      case "GET /api/devices/connected": return this.arrivals.request(id, url);
      case "POST /api/devices": return enroll(this.devices, this.links, await readBody(request));
      // Reached only through the Worker's own POST /api/installer (index.ts), which makes the file.
      case "POST /api/installer": return enrollWithCode(this.devices, this.links, await readBody(request));
      case "POST /api/devices/claim": return claim(this.devices, request, id);
      case "PATCH /api/devices": return rename(this.devices, id, await readBody(request));
      case "DELETE /api/devices": return this.forget(id);
      case "POST /api/devices/uninstall": return this.uninstall.request(id);
      case "DELETE /api/devices/uninstall": return this.uninstall.cancel(id);
      case "POST /api/uninstalled":
        return (await this.isDevice(request, id)) ? this.uninstall.uninstalled(id) : reply.unauthorized();
    }
    return reply.noRoute();
  }

  private async isDevice(request: Request, id: string): Promise<boolean> {
    const device = this.devices.get(id);
    return device !== undefined && sameDigest(await sha256(bearer(request) ?? ""), device.token_hash);
  }

  private tag(ws: WebSocket): string {
    return this.ctx.getTags(ws)[0];
  }

  private sockets(id: string): WebSocket[] {
    return this.openSockets(`${DEVICE}${id}`);
  }

  // A socket the hub has closed is listed until its peer answers the close, which a peer whose
  // connection died never does; sending on it throws. Only an open socket is anyone's.
  private openSockets(tag: string): WebSocket[] {
    return this.ctx.getWebSockets(tag).filter((ws) => ws.readyState === WebSocket.OPEN);
  }

  private async acceptDevice(request: Request, id: string, version: string | null): Promise<Response> {
    if (!(await this.isDevice(request, id))) return reply.unauthorized();
    for (const old of this.sockets(id)) old.close(CloseCode.replaced, "replaced by a newer connection");
    const response = this.accept(`${DEVICE}${id}`);
    this.devices.connected(id, version);
    this.uninstall.connected(id);
    this.arrivals.connected(id);
    return response;
  }

  private accept(tag: string): Response {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [tag]);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    relay(ws, this.tag(ws), message, (tag) => this.openSockets(tag));
  }

  // A hibernated socket's Close frame is not answered by the runtime (measured with workerd
  // 1.20261210 despite web_socket_auto_reply_to_close), so the hub answers it, with the peer's code
  // when that code may be sent (Cloudflare's own example); 1005 and 1006 may not.
  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason);
    else ws.close();
  }

  /** A device as GET /api/devices lists it. */
  private describe(d: Device) {
    return {
      id: d.id, name: d.name, online: this.sockets(d.id).length > 0,
      state: d.state, stateAt: isoTime(d.state_at), connectedAt: isoTime(d.connected_at), version: d.version,
    };
  }

  /** Takes a device off the list: its token stops working at once, and its open connection is
   *  closed. Nothing is uninstalled (that is `uninstall`). */
  private forget(id: string): Response {
    if (!this.devices.delete(id)) return reply.notFound();
    this.links.close(id, "removed from the hub");
    return Response.json({ id, removed: true });
  }
}
