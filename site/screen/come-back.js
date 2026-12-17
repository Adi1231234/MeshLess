// A live screen that ends with no one closing it (the PC's service restarted for an update, a
// network went away) comes back by itself once its PC is back. The hub says the moment the PC
// connects again (GET /api/devices/connected), so the page never asks again and again. A PC that
// is being removed, was uninstalled or was enrolled again is not coming back as this screen.
// No browser needed, so it is tested in Node (come-back.test.js).
import { standing } from "../manage/state.js";

// hub.latest(): the PC's record now. hub.arrival(since): its record once it has connected after
// `since` (an ISO time). Either is undefined when there is none to wait for: the PC is gone, or the
// time to wait is over. Resolves true once `attempt` has the screen live again, false when it
// will not be (or is no longer wanted).
export async function comeBack(hub, attempt, wanted) {
  let record = await hub.latest();
  while (record && wanted()) {
    const now = standing(record);
    if (now !== "online" && now !== "offline") return false; // removing, uninstalled, enrolled again
    if (now === "online") {
      try {
        await attempt();
        return true;
      } catch {
        // Still connected to the hub through the socket it is leaving: wait for the next one.
      }
    }
    record = wanted() ? await hub.arrival(record.connectedAt) : undefined;
  }
  return false;
}
