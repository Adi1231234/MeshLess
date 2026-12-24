// What a PC reported of itself ("device.<event>", docs/protocol.md, "The event log"), as page
// texts ([key, values]): a command it ran, a file it moved, a power action it took.
import { leftToRight } from "../i18n/direction.js";

/** What a PC reports is logged under this prefix. */
export const PREFIX = "device.";

/** What a PC reports to have opened: the one entry of its session, whose own the hub leaves out. */
export const OPENED = ["device.shell-opened", "device.screen-opened"];

const POWER = {
  restart: "events.reported.restart",
  shutdown: "events.reported.shutdown",
  sleep: "events.reported.sleep",
};

function commandRun({ exit, seconds, as_user: asUser }) {
  const key = exit === 0 ? "events.reported.commandDone" : "events.reported.commandFailed";
  return [asUser ? `${key}AsUser` : key, { exit, seconds }];
}

// A cut file's session ended before the file was closed, so it may not be whole.
const file = (key) => ({ path, size, cut }) => [cut ? `${key}Cut` : key, { path: leftToRight(path), size }];

const REPORTED = {
  "command-run": commandRun,
  "shell-opened": () => ["events.reported.shellOpened"],
  "screen-opened": () => ["events.reported.screenOpened"],
  "file-received": file("events.reported.fileReceived"),
  "file-sent": file("events.reported.fileSent"),
  "files-more": ({ files, size }) => ["events.reported.filesMore", { count: files, size }],
  power: ({ action }) => (Object.hasOwn(POWER, action) ? [POWER[action]] : null),
};

/** An entry a PC reported; an event of a newer pipe that this page does not know is named as it came. */
export function whatReported({ type, detail }) {
  const event = type.slice(PREFIX.length);
  const known = Object.hasOwn(REPORTED, event) ? REPORTED[event](detail ?? {}) : null;
  return known ?? ["events.what.reported", { event }];
}
