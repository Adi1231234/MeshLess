// The hub's plain-text error replies.
const text = (status: number) => (message: string) => new Response(message, { status });

export const reply = {
  badRequest: text(400),
  unauthorized: () => text(401)("unauthorized"),
  crossSite: () => text(403)("refused: not asked for by the site's own page"),
  siteOnly: () => text(403)("refused: only the site, with a person signed in, may do this"),
  notFound: () => text(404)("no such device"),
  noRequest: () => text(404)("no such request to join"),
  noRoute: () => text(404)("not found"),
  conflict: text(409),
  tooMany: text(429),
  unavailable: text(503),
};
