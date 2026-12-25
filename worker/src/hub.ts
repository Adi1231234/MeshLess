// The one Durable Object: every device keeps a hibernating WebSocket here, clients connect when
// they need a device, and the hub only passes signaling messages between them. It also keeps the
// event log (events/), tells the site's open pages of every change (watch/) and keeps the PCs
// asking to join (enroll/).
import { DurableObject } from "cloudflare:workers";
import { actorOf } from "./actor";
import { Arrivals } from "./arrivals/arrivals";
import { Clients } from "./clients";
import { describe } from "./describe";
import { enrollParts } from "./enroll/parts";
import type { Env } from "./env";
import { changeEntry } from "./events/changes";
import { listEvents } from "./events/list";
import { EventLog } from "./events/log";
import { Sessions } from "./events/sessions";
import { recordStart, startedAt } from "./events/started";
import { rename } from "./manage/manage";
import { type Device, Registry } from "./registry";
import { Presence } from "./presence";
import { reply } from "./reply";
import { readBody, versionOf } from "./request";
import { restore } from "./restore/restore";
import { readDeviceEvent } from "./signal/device-event";
import { relay } from "./signal/relay";
import { CLIENT, DEVICE, ENROLL, Sockets } from "./sockets";
import { Uninstall } from "./uninstall/uninstall";
import { Watchers } from "./watch/watch";

export class Hub extends DurableObject<Env> {
  private devices: Registry;
  private sockets: Sockets;
  private clients: Clients;
  private log: EventLog;
  private watchers: Watchers;
  private sessions: Sessions;
  private presence: Presence;
  private uninstall: Uninstall;
  private arrivals: Arrivals;
  private joining: ReturnType<typeof enrollParts>;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.devices = new Registry(ctx.storage.sql);
    this.sockets = new Sockets(ctx);
    this.clients = new Clients(this.sockets, env.CLIENT_TOKEN);
    this.log = new EventLog(ctx.storage.sql, (id) => this.devices.get(id)?.name);
    this.watchers = new Watchers(this.sockets, () => this.devices.all().map(this.describe),
      () => this.joining.waiting.list());
    this.log.onRecord = (entry) => this.watchers.event(entry);
    this.sessions = new Sessions(this.log);
    this.presence = new Presence(this.sockets, this.devices, this.log, this.watchers, () => startedAt(ctx));
    this.uninstall = new Uninstall(this.devices, this.presence);
    this.arrivals = new Arrivals(this.devices, this.describe);
    this.joining = enrollParts(ctx, this.devices, this.sockets, this.log, this.watchers);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); // keepalives never wake it
    ctx.blockConcurrencyWhile(async () => { // no event comes in before this is done
      await this.clients.started(); // first: the rest may tell the watchers
      this.presence.started();
      recordStart(ctx, this.log, env.VERSION.id);
    });
  }

  /** Answers a route, then logs what it changed and tells the watchers. */
  async fetch(request: Request): Promise<Response> {
    this.presence.endSilent();
    const url = new URL(request.url);
    const id = url.searchParams.get("id") ?? "";
    const route = `${request.method} ${url.pathname}`;
    const before = this.devices.get(id);
    const response = await this.route(route, request, url, id);
    const entry = await changeEntry(route, response, before, actorOf(request));
    if (entry) this.log.record(entry);
    if (request.method !== "GET" && response.ok) this.watchers.changed();
    return response;
  }

  private async route(route: string, request: Request, url: URL, id: string): Promise<Response> {
    switch (route) {
      case "GET /ws/device": return this.acceptDevice(request, id, versionOf(url));
      case "GET /ws/client":
        return this.clients.open(request, (note) => this.sockets.accept(`${CLIENT}${crypto.randomUUID()}`, note).response);
      case "GET /ws/watch": return this.clients.open(request, (note) => this.watchers.accept(note));
      case "GET /api/devices": return Response.json(this.devices.all().map(this.describe));
      case "GET /api/devices/connected": return this.arrivals.request(id, url);
      case "GET /api/events": return listEvents(this.log, url);
      case "PATCH /api/devices": return rename(this.devices, id, await readBody(request));
      case "DELETE /api/devices": return this.forget(id);
      case "POST /api/devices/restore": return restore(this.devices, this.log, await readBody(request), actorOf(request));
      case "POST /api/devices/uninstall": return this.uninstall.request(id);
      case "DELETE /api/devices/uninstall": return this.uninstall.cancel(id);
      case "POST /api/uninstalled":
        return (await this.joining.signIn.isDevice(request, id)) ? this.uninstall.uninstalled(id) : reply.unauthorized();
    }
    return (await this.joining.enrollment.route(route, request, url, actorOf(request))) ?? reply.noRoute();
  }

  /** The time the next request to join ends (enroll/waiting.ts). */
  async alarm(): Promise<void> {
    await this.joining.waiting.expire();
  }

  private async acceptDevice(request: Request, id: string, version: string | null): Promise<Response> {
    if (!(await this.joining.signIn.isDevice(request, id))) return reply.unauthorized();
    const response = this.presence.connect(id, version);
    this.uninstall.connected(id);
    this.arrivals.connected(id);
    return response;
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const tag = this.sockets.tag(ws);
    if (tag.startsWith(DEVICE)) {
      const report = readDeviceEvent(message);
      if (report) return this.sessions.reported(tag.slice(DEVICE.length), report);
    } else if (!tag.startsWith(CLIENT)) return; // a watcher, or a PC asking to join, only listens
    const sent = await relay(ws, tag, message, (to) => this.reach(to));
    if (sent?.type === "offer" && tag.startsWith(CLIENT)) this.sessions.offered(sent, this.sockets.note(ws).actor ?? null);
  }

  /** The open sockets of `tag`; a device's that has just dropped once it is back. */
  private async reach(tag: string): Promise<WebSocket[]> {
    this.presence.endSilent();
    if (tag.startsWith(DEVICE) && this.sockets.open(tag).length === 0) await this.arrivals.back(tag.slice(DEVICE.length));
    return this.sockets.open(tag);
  }

  // A hibernated socket's Close frame is not answered by the runtime (measured with workerd
  // 1.20261210 despite web_socket_auto_reply_to_close), so the hub answers it, with the peer's code
  // when that code may be sent (Cloudflare's own example); 1005 and 1006 may not.
  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason);
    else ws.close();
    this.presence.closed(ws, code, reason);
    const tag = this.sockets.tag(ws);
    if (tag.startsWith(ENROLL)) this.joining.waiting.closed(tag);
  }

  private describe = (d: Device) => describe(d, this.sockets.device(d.id).length > 0);

  /** Takes a device off the list: its key stops working at once, and its open connection is
   *  closed. Nothing is uninstalled (that is `uninstall`). */
  private forget(id: string): Response {
    if (!this.devices.delete(id)) return reply.notFound();
    this.presence.close(id, "removed from the hub");
    return Response.json({ id, removed: true });
  }
}
