// The hub's side of a screen coming back (come-back.js): the PC's record in the list on show, and
// in each list the hub pushes after it (list/live.js). Pushes are kept from the moment the screen
// is lost, so one that comes while a try is under way is not missed. After GIVE_UP_MS the screen
// says it ended, with its "Try again".
import { listedPcs } from "../list/devices.js";
import { DEVICES_PUSHED } from "../list/live.js";
import { comeBack } from "./come-back.js";

const GIVE_UP_MS = 3 * 60 * 1000; // an update's restart takes seconds, Windows' own a minute or two

// Resolves true once `attempt` has the screen of PC `id` live again, false when it will not be.
export async function reconnect(id, attempt, signal) {
  const until = Date.now() + GIVE_UP_MS;
  const find = (devices) => devices.find((device) => device.id === id) ?? null;
  let unseen = null;
  let wake = () => {};
  const pushed = ({ detail: { devices, fresh } }) => {
    unseen = { record: find(devices), fresh: fresh || Boolean(unseen?.fresh) };
    wake();
  };
  const next = () => new Promise((resolve) => {
    const end = () => {
      wake = () => {};
      clearTimeout(timer);
      signal.removeEventListener("abort", end);
      const news = unseen;
      unseen = null;
      resolve(news ?? undefined);
    };
    const timer = setTimeout(end, until - Date.now());
    signal.addEventListener("abort", end);
    wake = end;
    if (unseen) end();
  });
  addEventListener(DEVICES_PUSHED, pushed);
  try {
    return await comeBack({ latest: () => find(listedPcs()), next }, attempt, () => !signal.aborted && Date.now() < until);
  } finally {
    removeEventListener(DEVICES_PUSHED, pushed);
  }
}
