// How a PC's removal reads on its card: waiting to be removed, or uninstalled on the PC itself
// (then with the date and time, in the page's language).
const when = (iso) =>
  new Intl.DateTimeFormat(document.documentElement.lang || undefined, { dateStyle: "short", timeStyle: "short" })
    .format(new Date(iso));

/** The card's line for a PC being removed or already uninstalled; null for any other PC. */
export function stateText(device) {
  if (device.state === "uninstalled") return `הוסר מהמחשב ב-${when(device.stateAt)}`;
  if (device.state === "removing") return device.online ? "מסיר את MeshLess..." : "יוסר כשיתחבר";
  return null;
}
