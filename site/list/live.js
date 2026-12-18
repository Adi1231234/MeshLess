// The hub pushes the list the moment it changes (a PC connected, went away, was renamed, added or
// removed), each new entry of its log, and the PCs asking to join (GET /ws/watch,
// docs/protocol.md), so the page never asks again. A socket that drops comes back after a wait
// that doubles up to half a minute, and at once when the tab is shown again (a phone closes it in
// the background); each time it opens, the hub sends the whole list and every request.
import { showRequests } from "../join/requests.js";
import { showDevices } from "./devices.js";

/** A page event for each new log entry, the entry as `detail` (events/). */
export const EVENT_LOGGED = "event-logged";

/** A page event for each list pushed, `detail` {devices, fresh}: fresh for a socket's first list. */
export const DEVICES_PUSHED = "devices-pushed";

const FIRST_WAIT_MS = 1000;
const LONGEST_WAIT_MS = 30_000;

export function watchDevices(onOpen) {
  let socket = null;
  let wait = FIRST_WAIT_MS;
  let retry = 0;

  function connect() {
    clearTimeout(retry);
    socket = new WebSocket(new URL("/ws/watch", location.origin.replace(/^http/, "ws")));
    socket.onopen = () => (wait = FIRST_WAIT_MS);
    let fresh = true;
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.type === "devices") {
        showDevices(message.devices, onOpen);
        dispatchEvent(new CustomEvent(DEVICES_PUSHED, { detail: { devices: message.devices, fresh } }));
        fresh = false;
      }
      if (message.type === "enroll") showRequests(message.requests);
      if (message.type === "event") dispatchEvent(new CustomEvent(EVENT_LOGGED, { detail: message.event }));
    };
    socket.onclose = () => {
      retry = setTimeout(connect, wait);
      wait = Math.min(wait * 2, LONGEST_WAIT_MS);
    };
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && socket.readyState === WebSocket.CLOSED) connect();
  });
  connect();
}
