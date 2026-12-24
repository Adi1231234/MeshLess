// The sockets of clients and of the site's pages (/ws/client, /ws/watch). A socket outlives the
// check that opened it, and hibernation and a new version of the hub too, so the hub notes which
// client token opened it (its SHA-256) and, at every start, ends those of any other token: a new
// CLIENT_TOKEN reaches the hub only with a new start of it.
import { actorOf, MCP } from "./actor";
import { bearer, sameDigest, sha256 } from "./auth";
import { reply } from "./reply";
import { CloseCode } from "./signal/protocol";
import type { Note, Sockets } from "./sockets";

export class Clients {
  constructor(private sockets: Sockets, private token: string) {}

  /** Opens a socket through `accept`, with who opened it noted. While a version rolls out, the
   *  Worker that checked the token may still have the one before; the hub goes by its own. */
  async open(request: Request, accept: (note: Note) => Response): Promise<Response> {
    const actor = actorOf(request);
    if (actor !== MCP) return accept({ actor });
    const token = await sha256(bearer(request) ?? "");
    return sameDigest(token, await sha256(this.token)) ? accept({ actor, token }) : reply.unauthorized();
  }

  /** The hub starts: ends every socket that neither a person on the site nor today's token opened.
   *  One from before the hub noted this ends too, once; its page or program opens a new one. */
  async started(): Promise<void> {
    const today = await sha256(this.token);
    for (const ws of this.sockets.clients()) {
      const { actor, token } = this.sockets.note(ws);
      const byPerson = actor && actor !== MCP;
      if (!byPerson && !(token && sameDigest(token, today))) ws.close(CloseCode.ended, "sign in again");
    }
  }
}
