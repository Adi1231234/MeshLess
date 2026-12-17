// The hub's plain-text error replies.
const text = (status: number) => (message: string) => new Response(message, { status });

export const reply = {
  badRequest: text(400),
  unauthorized: () => text(401)("unauthorized"),
  crossSite: () => text(403)("refused: not asked for by the site's own page"),
  notFound: () => text(404)("no such device"),
  noRoute: () => text(404)("not found"),
  conflict: text(409),
  unavailable: text(503),
};
