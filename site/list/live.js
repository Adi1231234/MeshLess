// The hub pushes the list the moment it changes (a PC connected, went away, was renamed, added or
// removed), each new entry of its log, and the PCs asking to join (GET /ws/watch,
// docs/protocol.md), so the page never asks again. Each time the socket opens (socket.js keeps
// it), the hub sends the whole list and every request.
import { showRequests } from "../join/requests.js";
import { showDevices } from "./devices.js";
import { keepSocket } from "./socket.js";

/** A page event for each new log entry, the entry as `detail` (events/). */
export const EVENT_LOGGED = "event-logged";

/** A page event for each list pushed, `detail` {devices, fresh}: fresh for a socket's first list. */
export const DEVICES_PUSHED = "devices-pushed";

export function watchDevices(onOpen) {
  let fresh = true;
  keepSocket(new URL("/ws/watch", location.origin.replace(/^http/, "ws")), {
    opened: () => (fresh = true),
    received(data) {
      const message = JSON.parse(data);
      if (message.type === "devices") {
        showDevices(message.devices, onOpen);
        dispatchEvent(new CustomEvent(DEVICES_PUSHED, { detail: { devices: message.devices, fresh } }));
        fresh = false;
      }
      if (message.type === "enroll") showRequests(message.requests);
      if (message.type === "event") dispatchEvent(new CustomEvent(EVENT_LOGGED, { detail: message.event }));
    },
  });
}
