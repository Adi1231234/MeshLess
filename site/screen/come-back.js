// A live screen that ends with no one closing it (the PC's service restarted for an update, a
// network went away) comes back by itself once its PC is back. The hub pushes its list each time
// it changes, and again whenever the page's socket to it opens (list/live.js), so the page never
// asks. A PC that is being removed or was uninstalled is not coming back as this screen. No browser needed, so it is tested in Node (come-back.test.js).
import { standing } from "../manage/state.js";

// Waits between tries while the PC stays on the hub through the same connection: only the direct
// path failed (a dropped peer connection, a pipe the PC is still restarting), which needs no news
// from the hub to come back. The last one repeats.
export const AGAIN_MS = [1000, 2000, 4000, 8000];

// One try through the PC's connection `connectedAt`. Its offer went to the hub's socket of that
// connection, so once the PC is listed through a newer one no answer is coming: the try is
// cancelled then, not left to run out its time, and the newer one is tried at once.
async function tryThrough(hub, attempt, connectedAt) {
  const stale = new AbortController();
  const stop = hub.watch((record) => record?.online && record.connectedAt !== connectedAt && stale.abort());
  try {
    await attempt(stale.signal);
    return true;
  } catch {
    return false; // the direct path is still down, or the PC is still listed through the socket it is leaving
  } finally {
    stop();
  }
}

// hub.latest(): the PC's record on the list now. hub.next(wait): the news of the next list the hub
// pushes (or of the newest one pushed since the last call), {record, fresh}: the PC's record, null
// when it is gone; fresh when the list came as the socket opened (this computer's network may have
// just come back). Given a wait in ms and nothing pushed by then: {record, due: true}, the record
// as it is. Undefined once the time to wait is over. hub.watch(seen): calls seen(record) with the
// PC's record in each list pushed from now on, until the stop it returns. Resolves true once
// `attempt(signal)` has the screen live again, false when it will not be (or is no longer wanted).
export async function comeBack(hub, attempt, wanted) {
  let news = { record: hub.latest(), fresh: true };
  let tried; // the connection the last try went through
  let failed = 0; // tries in a row that failed through it
  let againAt = Infinity;
  while (news && wanted()) {
    const { record, fresh, due } = news;
    let at = Date.now(); // when this news came, or when the try it led to failed
    const now = record ? standing(record) : "gone";
    if (now !== "online" && now !== "offline") return false; // removing, uninstalled
    const same = now === "online" && record.connectedAt === tried;
    if (now === "online" && (!same || fresh || due || at >= againAt)) {
      if (!same) failed = 0;
      tried = record.connectedAt;
      if (await tryThrough(hub, attempt, tried)) return true;
      at = Date.now();
      againAt = at + AGAIN_MS[Math.min(failed++, AGAIN_MS.length - 1)];
    }
    const wait = now === "online" && record.connectedAt === tried ? Math.max(0, againAt - at) : undefined;
    news = wanted() ? await hub.next(wait) : undefined;
  }
  return false;
}
