// The PCs asking to join as GET /api/enroll lists them and the hub pushes them to the site
// (watch/), with what each shares with another: two asking under one name, or from one IP, may be
// one PC and someone else's, so the site warns and asks for a plain confirm.
import type { JoinRequest } from "./requests";

export type Shared = "computer" | "ip";

/** Which of its computer's name (case aside) and its IP another waiting request also has. */
export function sharedOf(request: JoinRequest, all: JoinRequest[]): Shared[] {
  const others = all.filter((other) => other.id !== request.id);
  const name = request.computer.toLowerCase();
  const shared: Shared[] = [];
  if (others.some((other) => other.computer.toLowerCase() === name)) shared.push("computer");
  if (request.ip !== "" && others.some((other) => other.ip === request.ip)) shared.push("ip");
  return shared;
}

export function listed(all: JoinRequest[], online: (id: string) => boolean) {
  return all.map((r) => ({
    id: r.id, computer: r.computer, user: r.user, windows: r.windows, version: r.version, ip: r.ip,
    requestedAt: new Date(r.requested_at).toISOString(), expiresAt: new Date(r.expires_at).toISOString(),
    online: online(r.id), shared: sharedOf(r, all),
  }));
}

/** What its log entries hold (enroll.requested, .approved, .rejected, .displaced, .expired). */
export const entryDetail = (r: JoinRequest) =>
  ({ request: r.id, computer: r.computer, user: r.user, windows: r.windows, version: r.version, ip: r.ip });
