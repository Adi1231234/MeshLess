// One PC's screen: noVNC over a direct data channel, in a view of its own.
import RFB from "novnc/core/rfb.js"; // noVNC 1.7.0, pinned by the import map in index.html
import { reasonOf, setText } from "../i18n/text.js";
import { $, showView } from "../lib/dom.js";
import { followMonitors } from "../monitors/menu.js";
import { scalePointer } from "../pointer/pointer.js";
import { sizePicture } from "../touch/zoom.js";
import { onFirstPicture } from "./first-picture.js";
import { openChannel } from "./peer.js";
import { reconnect } from "./reconnect.js";

// The screen on show: {device, rfb, close, back}. Events of a screen that is no longer current
// are ignored, so a closing one cannot overwrite the state of the next.
let current = null;

// The viewer's state (connecting, live, ended) is also told as a "screenstate" event, for the
// parts that act only on a live screen (onScreenState).
function show(session, state, key, values) {
  if (current !== session) return;
  $("viewer").dataset.state = state;
  setText($("status"), key, { name: session.device.name, ...values });
  for (const button of document.querySelectorAll("[data-live]")) button.disabled = state !== "live";
  $("viewer").dispatchEvent(new CustomEvent("screenstate", { detail: state }));
}

export const currentRfb = () => current?.rfb;

export const onScreenState = (handler) => $("viewer").addEventListener("screenstate", ({ detail }) => handler(detail));

// Lets go of the session's picture and connection.
function letGo(session) {
  session.rfb?.disconnect();
  session.close?.();
}

// Closed here (Disconnect, back to the list, the page left): it does not come back.
export function endScreen() {
  if (current) show(current, "ended", "screen.screenClosed"); // the parts that follow a live screen close too
  current?.back?.abort(); // a wait for its PC to come back
  if (current) letGo(current);
  current = null;
}

// A live screen ended with no one here closing it: it comes back once its PC does (reconnect.js),
// and only when it will not does it say how it ended, with its "Try again".
async function lost(session, key) {
  if (current !== session || session.back) return;
  const back = (session.back = new AbortController());
  letGo(session);
  show(session, "connecting", "screen.reconnecting");
  const live = await reconnect(session.device.id, (signal) => connect(session, signal), back.signal);
  if (session.back === back) session.back = null;
  if (!live) show(session, "ended", key);
}

// One try at the screen: resolves once it is live, throws when it could not be. `signal` cancels
// it while its connection is being made.
async function connect(session, signal) {
  const attempt = {};
  const ended = (key) => attempt.live && session.rfb === attempt.rfb && lost(session, key);
  const link = await openChannel(session.device.id, "screen", () => ended("screen.linkClosed"), signal);
  if (current !== session) return link.close(); // left while it was connecting
  // No await between the channel opening and noVNC taking it: the server speaks first, and a
  // message that comes before noVNC listens is lost.
  const rfb = (attempt.rfb = new RFB($("screen"), link.channel));
  sizePicture(rfb);
  // noVNC draws the PC's own pointer, whose shape the PC sends, here at the picture's scale. The
  // dot shows only while that pointer is hidden (no mouse at the PC, or before the first shape).
  scalePointer(rfb);
  rfb.showDotCursor = true;
  followMonitors(rfb); // the monitors button, for a PC with more than one
  Object.assign(session, { rfb, close: link.close });
  await new Promise((resolve, reject) => {
    // Live once the PC's picture is on show, not at noVNC's "connect", which comes before it.
    onFirstPicture(rfb, () => {
      if (attempt.over) return;
      attempt.live = true;
      // The keyboard goes to the PC at once, on a first open and after "Try again" alike; first,
      // so a dialog the live screen opens (touch/hint.js) hands it back here when it closes.
      if (current === session) rfb.focus({ preventScroll: true });
      show(session, "live", "screen.live");
      resolve();
    });
    rfb.addEventListener("disconnect", () => {
      attempt.over = true;
      if (attempt.live) return ended("screen.screenClosed");
      link.close();
      reject(Object.assign(new Error("the screen closed before it showed"), { closed: true }));
    });
  });
}

export async function showScreen(device) {
  endScreen();
  const session = { device };
  current = session;
  $("title").textContent = device.name;
  showView("screen");
  show(session, "connecting", "screen.connecting");
  try {
    await connect(session);
  } catch (error) {
    if (error.closed) show(session, "ended", "screen.screenClosed");
    else show(session, "ended", "screen.failed", { reason: reasonOf(error) });
  }
}

export const retryScreen = () => current && showScreen(current.device);

export const focusScreen = () => current?.rfb?.focus();

export const ctrlAltDel = () => current?.rfb?.sendCtrlAltDel(); // the lock screen wants it before typing
