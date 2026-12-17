// The one Durable Object: every device keeps a hibernating WebSocket here, clients connect when
// they need a device, and the hub only passes signaling messages between them.
import { DurableObject } from "cloudflare:workers";
import { bearer, sameDigest, sha256 } from "./auth";
import type { Env } from "./env";
import { type Body, enroll, rename } from "./manage/manage";
import { Registry } from "./registry";
import { Removal } from "./removal/removal";
import { reply } from "./reply";
import { type Peer, relay, sendJson } from "./signal";

const body = (request: Request): Promise<Body> => request.json<Body>().catch(() => ({}));
const DEVICE = "device:";
const isoTime = (time: number | null) => (time === null ? null : new Date(time).toISOString());

export class Hub extends DurableObject<Env> {
  private devices: Registry;
  private removal: Removal;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.devices = new Registry(ctx.storage.sql);
    this.removal = new Removal(this.devices, {
      send: (id, message) => this.sockets(id).forEach((ws) => sendJson(ws, message)),
      close: (id, reason) => this.disconnect(id, reason),
    });
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); // keepalives never wake it
    this.recordOpenSockets();
  }

  // A device's socket outlives the hub's code (a deploy, a wake from hibernation), so one accepted
  // before the hub kept connected_at has no time in its record although its device has connected.
  private recordOpenSockets(): void {
    for (const ws of this.ctx.getWebSockets()) {
      const tag = this.ctx.getTags(ws).find((t) => t.startsWith(DEVICE));
      if (tag) this.devices.connected(tag.slice(DEVICE.length), true);
    }
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const id = url.searchParams.get("id") ?? "";
    switch (`${request.method} ${url.pathname}`) {
      case "GET /ws/device": return this.acceptDevice(request, id);
      case "GET /ws/client": return this.accept(`client:${crypto.randomUUID()}`);
      case "GET /api/devices": return Response.json(this.list());
      case "POST /api/devices": return enroll(this.devices, await body(request));
      case "PATCH /api/devices": return rename(this.devices, id, await body(request));
      case "DELETE /api/devices": return this.remove(id);
      case "POST /api/devices/uninstall": return this.removal.request(id);
      case "DELETE /api/devices/uninstall": return this.removal.cancel(id);
      case "POST /api/uninstalled":
        return (await this.isDevice(request, id)) ? this.removal.uninstalled(id) : reply.unauthorized();
    }
    return reply.noRoute();
  }

  private async isDevice(request: Request, id: string): Promise<boolean> {
    const device = this.devices.get(id);
    return device !== undefined && sameDigest(await sha256(bearer(request) ?? ""), device.token_hash);
  }

  private sockets(id: string): WebSocket[] {
    return this.ctx.getWebSockets(`${DEVICE}${id}`);
  }

  private disconnect(id: string, reason: string): void {
    for (const ws of this.sockets(id)) ws.close(4001, reason);
  }

  private async acceptDevice(request: Request, id: string): Promise<Response> {
    if (!(await this.isDevice(request, id))) return reply.unauthorized();
    for (const old of this.sockets(id)) old.close(4000, "replaced by a newer connection");
    const response = this.accept(`${DEVICE}${id}`);
    this.devices.connected(id);
    this.removal.connected(id);
    return response;
  }

  private accept(tag: string): Response {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [tag]);
    server.serializeAttachment({ id: tag } satisfies Peer);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    relay(ws, message, (tag) => this.ctx.getWebSockets(tag));
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    ws.close(code === 1005 ? 1000 : code, "closed");
  }

  private list() {
    return this.devices.all().map((d) => ({
      id: d.id, name: d.name, online: this.sockets(d.id).length > 0,
      state: d.state, stateAt: isoTime(d.state_at), connectedAt: isoTime(d.connected_at),
    }));
  }

  /** Forget a device: its token stops working at once, and its open connection is closed. */
  private remove(id: string): Response {
    if (!this.devices.delete(id)) return reply.notFound();
    this.disconnect(id, "removed from the hub");
    return Response.json({ id, removed: true });
  }
}
