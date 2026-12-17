// A live screen that ends with no one closing it (the PC's service restarted for an update, a
// network went away) comes back by itself once its PC is back. The hub pushes its list each time
// it changes, and again whenever the page's socket to it opens (list/live.js), so the page never
// asks. A PC that is being removed, was uninstalled or was enrolled again is not coming back as
// this screen. No browser needed, so it is tested in Node (come-back.test.js).
import { standing } from "../manage/state.js";

// hub.latest(): the PC's record on the list now. hub.next(): the news of the next list the hub
// pushes (or of the newest one pushed since the last call), {record, fresh}: the PC's record, null
// when it is gone; fresh when the list came as the socket opened (this computer's network may have
// just come back). Undefined once the time to wait is over. Resolves true once `attempt` has the
// screen live again, false when it will not be (or is no longer wanted).
export async function comeBack(hub, attempt, wanted) {
  let news = { record: hub.latest(), fresh: true };
  let tried;
  while (news && wanted()) {
    const { record, fresh } = news;
    const now = record ? standing(record) : "gone";
    if (now !== "online" && now !== "offline") return false; // removing, uninstalled, enrolled again
    // A try that failed while the PC was listed through the same connection fails again, unless
    // it was this side that could not reach it.
    if (now === "online" && (fresh || record.connectedAt !== tried)) {
      tried = record.connectedAt;
      try {
        await attempt();
        return true;
      } catch {
        // Still listed through the socket it is leaving, or this network is still down.
      }
    }
    news = wanted() ? await hub.next() : undefined;
  }
  return false;
}
