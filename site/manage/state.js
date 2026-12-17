// A PC's line on its card and in its menu: connected or not, waiting to be removed, or
// uninstalled on the PC itself (with the date and time, which i18next writes in the page's
// language from the time as a number).

/** The PC's status as a page text, [key, values]. */
export function deviceStatus(device) {
  if (device.state === "uninstalled") return ["manage.state.uninstalled", { at: Date.parse(device.stateAt) }];
  if (device.state === "removing") return [device.online ? "manage.state.removingNow" : "manage.state.removingLater"];
  return [device.online ? "device.online" : "device.offline"];
}
