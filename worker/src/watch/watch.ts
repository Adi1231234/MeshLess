// GET /ws/watch: the site's open pages hear of every change the moment the hub makes it, instead
// of asking again. The hub sends the whole list on open and after each change ("devices"), and
// each new log entry ("event"); a watcher only listens (docs/protocol.md).
import type { ShownEntry } from "../events/log";
import { sendJson } from "../signal/relay";
import { type Sockets, WATCH } from "../sockets";

export class Watchers {
  constructor(private sockets: Sockets, private list: () => object[]) {}

  accept(): Response {
    const { response, server } = this.sockets.accept(WATCH);
    sendJson(server, { type: "devices", devices: this.list() });
    return response;
  }

  /** Something on the list changed: every watcher gets the list as it is now. */
  changed(): void {
    const watchers = this.sockets.open(WATCH);
    if (watchers.length === 0) return;
    const message = JSON.stringify({ type: "devices", devices: this.list() });
    for (const ws of watchers) ws.send(message);
  }

  event(entry: ShownEntry): void {
    const message = JSON.stringify({ type: "event", event: entry });
    for (const ws of this.sockets.open(WATCH)) ws.send(message);
  }
}
