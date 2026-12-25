// Adding a PC by approval (docs/protocol.md): a PC asks to join with its own device key
// (GET /ws/enroll) and waits; the site's person approves it, which makes it a device bound to that
// key, or rejects it. Its PC hears the answer at once on its socket.
import { describe } from "../describe";
import type { EventLog } from "../events/log";
import { MAX_NAME } from "../manage/names";
import type { Registry } from "../registry";
import { reply } from "../reply";
import { type Body, readBody } from "../request";
import { CloseCode } from "../signal/protocol";
import { sendJson } from "../signal/relay";
import { ENROLL, type Sockets } from "../sockets";
import { readDetails } from "./details";
import { entryDetail } from "./listed";
import { namingOf } from "./naming";
import type { Nonces } from "./nonces";
import type { Requests } from "./requests";
import type { SignIn } from "./sign-in";
import type { Waiting } from "./waiting";

export type EnrollParts = {
  devices: Registry; requests: Requests; sockets: Sockets; log: EventLog; nonces: Nonces; signIn: SignIn;
  waiting: Waiting;
};

export class Enrollment {
  constructor(private p: EnrollParts) {}

  /** The answer to an enroll route; null for any other route. `actor`: who asked (actor.ts). */
  async route(route: string, request: Request, url: URL, actor: string | null): Promise<Response | null> {
    const id = url.searchParams.get("id") ?? "";
    switch (route) {
      case "GET /api/challenge": return Response.json({ nonce: await this.p.nonces.issue() });
      case "GET /ws/enroll": return this.ask(request, url);
      case "GET /api/enroll": return Response.json(this.p.waiting.list());
      case "GET /api/enroll/name": return this.preview(id, url.searchParams.get("name"));
      case "POST /api/enroll/approve": return this.approve(id, await readBody(request), actor);
      case "POST /api/enroll/reject": return this.reject(id, actor);
    }
    return null;
  }

  private async ask(request: Request, url: URL): Promise<Response> {
    const { devices, requests, sockets, log, waiting } = this.p;
    const key = await this.p.signIn.keyOf(request, "");
    if (key === null) return reply.unauthorized();
    const details = readDetails(request, url);
    if (typeof details === "string") return reply.badRequest(details);
    const device = devices.byKey(key);
    if (device) return approvedAlready(device.id);
    const older = requests.byKey(key);
    if (older) waiting.answer(older.id, null, CloseCode.replaced, "replaced by a newer connection");
    const added = older ? { asked: requests.update(older.id, details) } : requests.add(key, details, Date.now());
    if (!added) return reply.tooMany("too many PCs are asking to join; ask again later");
    const { asked, displaced } = added;
    if (displaced) waiting.displaced(displaced);
    if (!older) {
      log.record({ device: "", type: "enroll.requested", actor: null, name: asked.computer, detail: entryDetail(asked) });
    }
    const { response, server } = sockets.accept(ENROLL + asked.id);
    sendJson(server, { from: "hub", type: "pending", request: asked.id });
    await waiting.changed();
    return response;
  }

  /** What approving the request under `name` would give it, for the person to see first. */
  private preview(id: string, name: string | null): Response {
    const { devices, requests } = this.p;
    const asked = requests.get(id);
    if (!asked) return reply.noRequest();
    const naming = namingOf(asked, name, requests.all(), devices);
    return naming ? Response.json(naming) : badName();
  }

  private async approve(id: string, body: Body, actor: string | null): Promise<Response> {
    const { devices, requests, log, waiting } = this.p;
    const asked = requests.get(id);
    if (!asked) return reply.noRequest();
    const naming = namingOf(asked, body.name, requests.all(), devices);
    if (naming === null) return badName();
    const { name, id: deviceId, shared } = naming;
    // A caller that says no id was never shown the PCs that go by the name: it is asked as before.
    const existing = body.deviceId === undefined ? [] : naming.existing;
    if (shared.length + existing.length > 0 && body.confirm !== true) {
      return Response.json({ error: "confirm", shared, ...(existing.length > 0 && { existing }) }, { status: 409 });
    }
    if (body.deviceId !== undefined && body.deviceId !== deviceId) return reply.conflict("the name now gives another id");
    if (devices.byKey(asked.key)) return reply.conflict("this PC's key already belongs to a device");
    devices.putWithKey(deviceId, name, asked.key, asked.computer);
    requests.delete(id);
    waiting.answer(id, { type: "approved", id: deviceId }, 1000, "approved");
    log.record({ device: deviceId, type: "enroll.approved", actor, name: asked.computer, detail: entryDetail(asked) });
    await waiting.changed();
    const device = devices.get(deviceId);
    return device ? Response.json(describe(device, false)) : reply.notFound();
  }

  private async reject(id: string, actor: string | null): Promise<Response> {
    const asked = this.p.requests.delete(id);
    if (!asked) return reply.noRequest();
    this.p.waiting.answer(id, { type: "rejected" }, CloseCode.ended, "rejected");
    this.p.log.record({ device: "", type: "enroll.rejected", actor, name: asked.computer, detail: entryDetail(asked) });
    await this.p.waiting.changed();
    return Response.json({ id, rejected: true });
  }
}

const badName = () => reply.badRequest(`name: 1-${MAX_NAME} characters`);

/** A PC whose key is already a device's hears its id at once, on a socket the hub does not keep. */
function approvedAlready(id: string): Response {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  sendJson(server, { from: "hub", type: "approved", id });
  server.close(1000, "approved");
  return new Response(null, { status: 101, webSocket: client });
}
