// GET /ws/watch: the site's open pages hear of every change the moment the hub makes it, instead
// of asking again. The hub sends the whole list on open and after each change ("devices"), and
// each new log entry ("event"), and the PCs asking to join on open and after each change
// ("enroll"); a watcher only listens (docs/protocol.md).
import type { ShownEntry } from "../events/log";
import { sendJson } from "../signal/relay";
import { type Note, type Sockets, WATCH } from "../sockets";

export class Watchers {
  constructor(private sockets: Sockets, private list: () => object[], private requests: () => object[]) {}

  accept(note: Note): Response {
    const { response, server } = this.sockets.accept(WATCH, note);
    sendJson(server, { type: "devices", devices: this.list() });
    sendJson(server, { type: "enroll", requests: this.requests() });
    return response;
  }

  /** Something on the list changed: every watcher gets the list as it is now. */
  changed(): void {
    this.send(() => ({ type: "devices", devices: this.list() }));
  }

  /** A PC asked to join, or a request was answered or ended, or its PC came or went. */
  enrollChanged(): void {
    this.send(() => ({ type: "enroll", requests: this.requests() }));
  }

  event(entry: ShownEntry): void {
    this.send(() => ({ type: "event", event: entry }));
  }

  // Made only when someone watches.
  private send(message: () => object): void {
    const watchers = this.sockets.open(WATCH);
    if (watchers.length === 0) return;
    const text = JSON.stringify(message());
    for (const ws of watchers) ws.send(text);
  }
}
