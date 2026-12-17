// Access's sign-in cookie goes with a request whichever web site's page made it (SameSite=None is
// Access's default), so a page elsewhere could have a signed-in person's browser post to the hub
// (uninstall a PC) or open a client socket. A browser names the page a request comes from in
// `Origin` on every such request: one that changes something, or opens a socket, must come from
// the site's own address. Reading needs no check: another site's page cannot read the answer.
import { isUpgrade } from "../request";

const READS = ["GET", "HEAD"];

export function isFromSite(request: Request, url: URL): boolean {
  const reads = READS.includes(request.method) && !isUpgrade(request);
  return reads || request.headers.get("Origin") === url.origin;
}
