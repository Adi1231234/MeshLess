// The hub's side of a screen coming back (come-back.js): the PC's record in the list on show, and
// in each list the hub pushes after it (list/live.js). Pushes are kept from the moment the screen
// is lost, so one that comes while a try is under way is not missed. After GIVE_UP_MS the screen
// says it ended, with its "Try again".
import { listedPcs } from "../list/devices.js";
import { DEVICES_PUSHED } from "../list/live.js";
import { comeBack } from "./come-back.js";

const GIVE_UP_MS = 3 * 60 * 1000; // an update's restart takes seconds, Windows' own a minute or two

// Resolves true once `attempt(signal)` has the screen of PC `id` live again, false when it will
// not be. An abort of `signal` (the screen closed here) cancels a try under way too.
export async function reconnect(id, attempt, signal) {
  const until = Date.now() + GIVE_UP_MS;
  const find = (devices) => devices.find((device) => device.id === id) ?? null;
  let unseen = null;
  let wake = () => {};
  const pushed = ({ detail: { devices, fresh } }) => {
    unseen = { record: find(devices), fresh: fresh || Boolean(unseen?.fresh) };
    wake();
  };
  // With a wait (come-back.js), a list that pushes nothing by then still has the PC tried again.
  const next = (wait = Infinity) => new Promise((resolve) => {
    const left = until - Date.now();
    const end = (again) => {
      wake = () => {};
      clearTimeout(timer);
      signal.removeEventListener("abort", end);
      const news = unseen ?? (again === true && !signal.aborted ? { record: find(listedPcs()), due: true } : undefined);
      unseen = null;
      resolve(news);
    };
    const timer = setTimeout(() => end(wait < left), Math.min(wait, left));
    signal.addEventListener("abort", end);
    wake = end;
    if (unseen) end();
  });
  // The PC's record in each list pushed while a try is under way (a newer connection makes it stale).
  const watch = (seen) => {
    const each = ({ detail: { devices } }) => seen(find(devices));
    addEventListener(DEVICES_PUSHED, each);
    return () => removeEventListener(DEVICES_PUSHED, each);
  };
  addEventListener(DEVICES_PUSHED, pushed);
  try {
    const hub = { latest: () => find(listedPcs()), next, watch };
    return await comeBack(hub, (stale) => attempt(AbortSignal.any([stale, signal])), () => !signal.aborted && Date.now() < until);
  } finally {
    removeEventListener(DEVICES_PUSHED, pushed);
  }
}
