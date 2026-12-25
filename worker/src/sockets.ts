// The hub's hibernating sockets. A socket's first tag is who it is: "device:<id>",
// "client:<uuid>", "watch" or "enroll:<request id>" (a PC asking to join); it lasts through hibernation with the socket, as does its
// attachment (Note).

export const DEVICE = "device:";
export const CLIENT = "client:";
export const WATCH = "watch";
export const ENROLL = "enroll:";

/** What the hub notes on a socket: who opened a client's or a watcher's (actor.ts) and, for the MCP,
 *  the SHA-256 of the client token it used (clients.ts); that the hub itself ended a device's, so its
 *  close is not taken as the device going away. */
export type Note = { actor?: string | null; token?: string; ended?: boolean };

export class Sockets {
  constructor(private ctx: DurableObjectState) {}

  tag(ws: WebSocket): string {
    return this.ctx.getTags(ws)[0];
  }

  note(ws: WebSocket): Note {
    return (ws.deserializeAttachment() as Note | null) ?? {};
  }

  // A socket the hub has closed is listed until its peer answers the close, which a peer whose
  // connection died never does; sending on it throws. Only an open socket is anyone's.
  open(tag?: string): WebSocket[] {
    return this.ctx.getWebSockets(tag).filter((ws) => ws.readyState === WebSocket.OPEN);
  }

  /** The open sockets of clients and watchers. */
  clients(): WebSocket[] {
    return this.open().filter((ws) => this.tag(ws).startsWith(CLIENT) || this.tag(ws) === WATCH);
  }

  /** Whether the runtime lists a socket of `tag`, open or closing. */
  any(tag: string): boolean {
    return this.ctx.getWebSockets(tag).length > 0;
  }

  device(id: string): WebSocket[] {
    return this.open(`${DEVICE}${id}`);
  }

  /** When the runtime last answered a ping of `id` (it does so without waking the hub); null when it
   *  knows of none. */
  lastPing(id: string): number | null {
    const [ws] = this.device(id);
    return (ws && this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime()) ?? null;
  }

  /** Closes `id`'s open sockets as the hub's own doing; how many there were. */
  endDevice(id: string, code: number, reason: string): number {
    const open = this.device(id);
    for (const ws of open) {
      ws.serializeAttachment({ ...this.note(ws), ended: true } satisfies Note);
      ws.close(code, reason);
    }
    return open.length;
  }

  accept(tag: string, note: Note = {}): { response: Response; server: WebSocket } {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, [tag]);
    server.serializeAttachment(note);
    return { response: new Response(null, { status: 101, webSocket: client }), server };
  }
}
