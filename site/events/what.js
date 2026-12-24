// What a log entry says, as page texts ([key, values]): what happened, and who did it. The entry
// types and their details are the hub's (docs/protocol.md, "The event log"); the words of what a
// PC reports of itself are in reported.js.
import { PREFIX, whatReported } from "./reported.js";

/** The actor of the MCP: whoever holds the client token. */
const MCP = "mcp";
/** The same, as older hubs logged it. */
const CLIENT = "client";
/** The actor of the hub's own entries. */
const HUB = "hub";

// A deploy's version id is a UUID: its first 8 characters tell deploys apart, as a short commit id
// does, and keep the row on one line; the whole is the row's tooltip (wholeOf).
const SHORT = 8;

// What a person's session is for, by the channel the site named. A terminal or a screen that
// opened has the PC's own entry instead (reported.js); one that did not, and a session of an older
// site, which named none, is only a connection.
const OPENS = { files: "events.what.sessionFiles", control: "events.what.sessionControl" };

function session({ actor, detail }) {
  if (actor === MCP || actor === CLIENT) return ["events.what.sessionClient"];
  return [Object.hasOwn(OPENS, detail?.channel ?? "") ? OPENS[detail.channel] : "events.what.sessionSite"];
}

const WHAT = {
  connected: ({ detail }) =>
    detail?.version ? ["events.what.connectedVersion", { version: detail.version }] : ["events.what.connected"],
  disconnected: ({ detail }) => [
    detail?.reason ? "events.what.disconnectedReason" : "events.what.disconnected",
    { code: detail?.code ?? "", reason: detail?.reason ?? "" },
  ],
  enrolled: () => ["events.what.enrolled"],
  claimed: () => ["events.what.claimed"],
  renamed: ({ detail }) => ["events.what.renamed", { from: detail?.from ?? "" }],
  deleted: () => ["events.what.deleted"],
  "uninstall-requested": () => ["events.what.uninstallRequested"],
  "uninstall-cancelled": () => ["events.what.uninstallCancelled"],
  uninstalled: ({ detail }) => [detail?.removed ? "events.what.uninstalledAsked" : "events.what.uninstalledAtPc"],
  session,
  "hub.started": ({ detail }) => ["events.what.hubStarted", { version: (detail?.version ?? "").slice(0, SHORT) }],
  // A PC that asked to join by its own key, and what became of the request (the entry's name is
  // the computer's).
  "enroll.requested": () => ["events.what.enrollRequested"],
  "enroll.approved": () => ["events.what.enrollApproved"],
  "enroll.rejected": () => ["events.what.enrollRejected"],
  "enroll.expired": () => ["events.what.enrollExpired"],
  "enroll.displaced": () => ["events.what.enrollDisplaced"],
  "key-registered": () => ["events.what.keyRegistered"],
  restored: () => ["events.what.restored"],
};

// A type of a newer hub that this page does not know yet is named as it came.
const unlisted = (entry) =>
  entry.type.startsWith(PREFIX) ? whatReported(entry) : ["events.what.other", { type: entry.type }];

export const whatHappened = (entry) => (Object.hasOwn(WHAT, entry.type) ? WHAT[entry.type] : unlisted)(entry);

/** The whole of what an entry's words cut short (a deploy's version id), for its tooltip; else null. */
export const wholeOf = ({ type, detail }) =>
  type === "hub.started" && detail?.version?.length > SHORT ? detail.version : null;

/** Who did it: the PC itself (no actor), the MCP, the hub, or the signed-in person. */
export function whoDidIt(actor) {
  if (actor === null || actor === undefined) return ["events.who.pc"];
  if (actor === MCP) return ["events.who.mcp"];
  if (actor === CLIENT) return ["events.who.client"];
  if (actor === HUB) return ["events.who.hub"];
  return null; // the person's email, shown as it is
}
