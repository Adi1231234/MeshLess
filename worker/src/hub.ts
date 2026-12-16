// The one Durable Object: every device keeps a hibernating WebSocket here, clients connect when
// they need a device, and the hub only passes signaling messages between them.
import { DurableObject } from "cloudflare:workers";
import { newToken, sameDigest, sha256 } from "./auth";
import type { Env, Peer, Signal } from "./env";

type Row = { id: string; name: string; token_hash: string };

export class Hub extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS devices (id TEXT PRIMARY KEY, name TEXT NOT NULL, token_hash TEXT NOT NULL)",
    );
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); // keepalives never wake it
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/ws/device") return this.acceptDevice(request, url.searchParams.get("id") ?? "");
    if (url.pathname === "/ws/client") return this.accept(`client:${crypto.randomUUID()}`);
    if (url.pathname === "/api/devices" && request.method === "GET") return Response.json(this.list());
    if (url.pathname === "/api/devices" && request.method === "POST") return this.enroll(await request.json());
    if (url.pathname === "/api/devices" && request.method === "DELETE") return this.remove(url.searchParams.get("id") ?? "");
    return new Response("not found", { status: 404 });
  }

  private async acceptDevice(request: Request, id: string): Promise<Response> {
    const row = this.row(id);
    const token = (request.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
    if (!row || !sameDigest(await sha256(token), row.token_hash)) return new Response("unauthorized", { status: 401 });
    for (const old of this.ctx.getWebSockets(`device:${id}`)) old.close(4000, "replaced by a newer connection");
    return this.accept(`device:${id}`);
  }

  private accept(tag: string): Response {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [tag]);
    server.serializeAttachment({ id: tag } satisfies Peer);
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const from = (ws.deserializeAttachment() as Peer).id;
    let signal: Signal;
    try {
      signal = JSON.parse(typeof message === "string" ? message : new TextDecoder().decode(message));
    } catch {
      return ws.send(JSON.stringify({ type: "error", error: "not JSON" }));
    }
    const allowed = from.startsWith("device:") ? "client:" : "device:"; // clients talk to devices only, and back
    const targets = signal.to?.startsWith(allowed) ? this.ctx.getWebSockets(signal.to) : [];
    if (targets.length === 0) {
      return ws.send(JSON.stringify({ type: "error", error: "unreachable", to: signal.to, session: signal.session }));
    }
    for (const target of targets) target.send(JSON.stringify({ ...signal, from }));
  }

  async webSocketClose(ws: WebSocket, code: number): Promise<void> {
    ws.close(code === 1005 ? 1000 : code, "closed");
  }

  private list() {
    return this.ctx.storage.sql
      .exec<Row>("SELECT id, name FROM devices ORDER BY name")
      .toArray()
      .map((d) => ({ id: d.id, name: d.name, online: this.ctx.getWebSockets(`device:${d.id}`).length > 0 }));
  }

  private row(id: string): Row | undefined {
    return this.ctx.storage.sql.exec<Row>("SELECT * FROM devices WHERE id = ?", id).toArray()[0];
  }

  /** Add a device, or give an existing one a new token (the old one stops working). */
  private async enroll(body: { id?: string; name?: string }): Promise<Response> {
    const id = (body.id ?? "").trim().toLowerCase();
    if (!/^[a-z0-9-]{1,63}$/.test(id)) return new Response("id: 1-63 of a-z 0-9 -", { status: 400 });
    const token = newToken();
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO devices (id, name, token_hash) VALUES (?, ?, ?)",
      id, body.name?.trim() || id, await sha256(token),
    );
    return Response.json({ id, token });
  }

  /** Forget a device: its token stops working at once, and its open connection is closed. */
  private remove(id: string): Response {
    if (!this.row(id)) return new Response("no such device", { status: 404 });
    this.ctx.storage.sql.exec("DELETE FROM devices WHERE id = ?", id);
    for (const ws of this.ctx.getWebSockets(`device:${id}`)) ws.close(4001, "removed from the hub");
    return Response.json({ id, removed: true });
  }
}
