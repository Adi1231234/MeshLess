// A PC's line on its card and in its menu: connected or not, never connected (added but its
// installer never ran, or ran and failed), waiting to be removed, or uninstalled on the PC itself
// (with the date and time, which i18next writes in the page's language from the time as a number).
// A PC that is not connected says since when: the time alone today, the date and time before.

/** Where the PC stands: "online", "offline", "never" (never connected), "removing" or "uninstalled". */
export function standing(device) {
  if (device.state) return device.state;
  if (device.online) return "online";
  return device.connectedAt === null ? "never" : "offline";
}

const sameDay = (a, b) => a.toDateString() === b.toDateString();

function offline(device) {
  const since = Date.parse(device.disconnectedAt);
  // Since the hub kept it (an older hub did not), and only if it came after the last connection.
  if (!(since >= Date.parse(device.connectedAt))) return ["device.offline"];
  return [sameDay(new Date(since), new Date()) ? "device.offlineSince" : "device.offlineSinceDay", { at: since }];
}

const TEXTS = {
  online: () => ["device.online"],
  offline,
  never: () => ["manage.state.never"],
  removing: (device) => [device.online ? "manage.state.removingNow" : "manage.state.removingLater"],
  uninstalled: (device) => ["manage.state.uninstalled", { at: Date.parse(device.stateAt) }],
};

/** The PC's status as a page text, [key, values]. */
export const deviceStatus = (device) => TEXTS[standing(device)](device);
