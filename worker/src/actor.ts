// Who asked: the Worker knows (index.ts), the hub's Durable Object records it in its event log
// (events/). It goes from one to the other in a header the Worker always sets itself, so a
// caller's own copy of the header never counts.

export const ACTOR_HEADER = "MeshLess-Actor";

/** The site's person (their Access email) or a client program (`CLIENT`); none for a device. */
export const CLIENT = "client";

export function withActor(request: Request, actor: string | null): Request {
  const marked = new Request(request);
  if (actor === null) marked.headers.delete(ACTOR_HEADER);
  else marked.headers.set(ACTOR_HEADER, actor);
  return marked;
}

export const actorOf = (request: Request): string | null => request.headers.get(ACTOR_HEADER) || null;
