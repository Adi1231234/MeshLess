// The hub pushes the list the moment it changes (a PC connected, went away, was renamed, added or
// removed), and each new entry of its log (GET /ws/watch, docs/protocol.md), so the page never asks
// again. A socket that drops comes back after a wait that doubles up to half a minute, and at once
// when the tab is shown again (a phone closes it in the background); each time it opens, the hub
// sends the whole list.
import { showDevices } from "./devices.js";

/** A page event for each new log entry, the entry as `detail` (events/). */
export const EVENT_LOGGED = "event-logged";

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
    socket.onmessage = ({ data }) => {
      const message = JSON.parse(data);
      if (message.type === "devices") showDevices(message.devices, onOpen);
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
