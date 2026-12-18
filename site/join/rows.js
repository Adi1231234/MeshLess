// What a card says of a PC asking to join (GET /api/enroll, docs/protocol.md), as page texts
// ({key, values}) or the PC's own words. Each line is [label, value]; what the PC did not say is
// left out.
const text = (key, values = {}) => ({ key, values });
const at = (iso) => text("join.at", { at: Date.parse(iso) });

export function joinRows(request) {
  const rows = [
    [text("join.user"), request.user || text("join.nobody")],
    [text("join.windows"), request.windows],
    [text("join.version"), request.version || text("join.unknown")],
    [text("join.ip"), request.ip],
    [text("join.asked"), at(request.requestedAt)],
    [text("join.ends"), at(request.expiresAt)],
  ];
  return rows.filter(([, value]) => value);
}

/** Its warning when another waiting request shares its computer's name, its IP or both. */
export function warningOf(shared = []) {
  const name = shared.includes("computer"), ip = shared.includes("ip");
  if (name && ip) return "join.shared.both";
  if (name) return "join.shared.computer";
  return ip ? "join.shared.ip" : null;
}

/** Whether `online` is the PC waiting on its socket now ([key] for the card's state line). */
export const stateOf = (request) => (request.online ? "join.waiting" : "join.away");
