// The PCs waiting to join as the hub keeps them: their sockets ("enroll:<request id>"), each told
// its answer the moment there is one; the site's open pages told of every change (watch/); and the
// hub's alarm set to when the next request ends, so it ends them itself (docs/protocol.md).
import type { EventLog } from "../events/log";
import { HUB_ACTOR } from "../events/started";
import { CloseCode } from "../signal/protocol";
import { sendJson } from "../signal/relay";
import { ENROLL, type Sockets } from "../sockets";
import type { Watchers } from "../watch/watch";
import { entryDetail, listed } from "./listed";
import type { JoinRequest, Requests } from "./requests";

export class Waiting {
  constructor(private ctx: DurableObjectState, private requests: Requests, private sockets: Sockets,
    private log: EventLog, private watchers: Watchers) {}

  /** As GET /api/enroll lists them. */
  list() {
    return listed(this.requests.all(), (id) => this.sockets.open(ENROLL + id).length > 0);
  }

  /** Tells request `id`'s PC `message` (from the hub), if any, and closes its socket with `code`. */
  answer(id: string, message: object | null, code: number, reason: string): void {
    for (const ws of this.sockets.open(ENROLL + id)) {
      if (message) sendJson(ws, { from: "hub", ...message });
      ws.close(code, reason);
    }
  }

  /** The list changed: the watchers hear of it, and the alarm is set to the next end. */
  async changed(): Promise<void> {
    this.watchers.enrollChanged();
    const next = this.requests.nextEnd();
    if (next === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(next);
  }

  /** A waiting PC's socket closed or dropped: the site shows it offline. */
  closed(tag: string): void {
    if (this.requests.get(tag.slice(ENROLL.length))) this.watchers.enrollChanged();
  }

  /** `request` made room for one from another network (requests.ts): its PC asks again later. */
  displaced(request: JoinRequest): void {
    this.answer(request.id, null, CloseCode.replaced, "a PC on a network with fewer asking took its place");
    this.recordEnd("enroll.displaced", request);
  }

  /** The hub's alarm: the requests that have ended go, and their PCs are told. */
  async expire(): Promise<void> {
    for (const ended of this.requests.deleteEnded(Date.now())) {
      this.answer(ended.id, { type: "expired" }, CloseCode.ended, "the request to join expired");
      this.recordEnd("enroll.expired", ended);
    }
    await this.changed();
  }

  private recordEnd(type: string, ended: JoinRequest): void {
    this.log.record({ device: "", type, actor: HUB_ACTOR, name: ended.computer, detail: entryDetail(ended) });
  }
}
