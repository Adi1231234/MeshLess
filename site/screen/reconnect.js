// The hub's side of a screen coming back (come-back.js): the PC's record now, and its record the
// moment it connects again. When this computer is offline, the wait goes on once it is online
// again (the browser's "online" event), from the PC's record then: the PC may never have left.
// After GIVE_UP_MS the screen says it ended, with its "Try again".
import { api, request } from "../lib/api.js";
import { comeBack } from "./come-back.js";

const GIVE_UP_MS = 3 * 60 * 1000; // an update's restart takes seconds, Windows' own a minute or two
const HELD_SECONDS = 600; // the longest the hub holds one request

// Resolves when `signal` aborts or `until` passes (false) or this computer is online again (true).
function onlineAgain(until, signal) {
  return new Promise((resolve) => {
    const end = (back) => {
      clearTimeout(timer);
      removeEventListener("online", online);
      signal.removeEventListener("abort", aborted);
      resolve(back);
    };
    const online = () => end(true);
    const aborted = () => end(false);
    const timer = setTimeout(aborted, until - Date.now());
    addEventListener("online", online);
    signal.addEventListener("abort", aborted);
  });
}

// Resolves true once `attempt` has the screen of PC `id` live again, false when it will not be.
export function reconnect(id, attempt, signal) {
  const until = Date.now() + GIVE_UP_MS;
  const query = `id=${encodeURIComponent(id)}`;
  // A hub call; with no network it waits to be online and gives the PC's record then.
  const ask = async (call) => {
    try {
      return await call();
    } catch (error) {
      if (error.status === 404 || signal.aborted) return undefined; // gone, or left
      return (await onlineAgain(until, signal)) ? ask(latest) : undefined;
    }
  };
  const latest = async () => (await api("/api/devices", { signal })).find((device) => device.id === id);
  const held = async (since) => {
    const wait = Math.min(HELD_SECONDS, Math.ceil((until - Date.now()) / 1000));
    if (wait <= 0) return undefined;
    const path = `/api/devices/connected?${query}&after=${encodeURIComponent(since)}&wait=${wait}`;
    const reply = await request(path, { signal });
    return reply.status === 200 ? reply.json() : undefined; // 204: the time to wait is over
  };
  const hub = { latest: () => ask(latest), arrival: (since) => ask(() => held(since)) };
  return comeBack(hub, attempt, () => !signal.aborted);
}
