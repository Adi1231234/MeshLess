// A PC's line on its card and in its menu: connected or not, never connected (added but its
// installer never ran, or ran and failed), waiting to be removed, or uninstalled on the PC itself
// (with the date and time, which i18next writes in the page's language from the time as a number).

/** Where the PC stands: "online", "offline", "never" (never connected), "removing" or "uninstalled". */
export function standing(device) {
  if (device.state) return device.state;
  if (device.online) return "online";
  return device.connectedAt === null ? "never" : "offline";
}

const TEXTS = {
  online: () => ["device.online"],
  offline: () => ["device.offline"],
  never: () => ["manage.state.never"],
  removing: (device) => [device.online ? "manage.state.removingNow" : "manage.state.removingLater"],
  uninstalled: (device) => ["manage.state.uninstalled", { at: Date.parse(device.stateAt) }],
};

/** The PC's status as a page text, [key, values]. */
export const deviceStatus = (device) => TEXTS[standing(device)](device);
