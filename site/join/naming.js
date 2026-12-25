// What the hub says a name would give a PC asking to join (GET /api/enroll/name, docs/protocol.md),
// as the lines of the approval's dialog: page texts ({key, values}), a warning marked `warn`.
import { warningOf } from "./rows.js";

const SAME = { name: "join.naming.sameName", computer: "join.naming.sameComputer" };

/** Why the id is not simply the name, or null. */
function hintOf(naming) {
  if (naming.generic) return { key: "join.naming.generic" };
  return naming.numbered ? { key: "join.naming.numbered" } : null;
}

const warningsOf = (naming, computer) => [
  ...naming.existing.map(({ id, name, same }) => ({ key: SAME[same], values: { id, name, computer }, warn: true })),
  ...[warningOf(naming.shared)].filter(Boolean).map((key) => ({ key, warn: true })),
];

/** `lines` below the id, and whether approving needs a plain confirm of a warning among them. */
export function namingLines(naming, computer) {
  const warnings = warningsOf(naming, computer);
  return { lines: [hintOf(naming), ...warnings].filter(Boolean), confirm: warnings.length > 0 };
}
