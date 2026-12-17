// A PC just added shows in the list as connected the moment it connects: the hub holds
// GET /api/devices/connected open until then (docs/protocol.md), so the page never asks again and
// again. A new PC has never connected, so its first connection counts whenever it comes.
import { send } from "../lib/api.js";
import { changed } from "./changed.js";

const HELD_SECONDS = 600; // the longest the hub holds one request
const EVER = new Date(0).toISOString();

export async function awaitArrival(id) {
  const path = `/api/devices/connected?id=${encodeURIComponent(id)}&after=${EVER}&wait=${HELD_SECONDS}`;
  for (;;) {
    // A PC taken off the list meanwhile (404) or a lost connection ends the wait.
    const reply = await send(path, "GET").catch(() => null);
    if (reply?.status === 200) return changed();
    if (reply?.status !== 204) return;
  }
}
