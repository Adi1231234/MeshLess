// One PC's screen: noVNC over a direct data channel, in a view of its own.
import RFB from "novnc/core/rfb.js"; // noVNC 1.7.0, pinned by the import map in index.html
import { reasonOf, setText } from "../i18n/text.js";
import { $, showView } from "../lib/dom.js";
import { scalePointer } from "../pointer/pointer.js";
import { sizePicture } from "../touch/zoom.js";
import { openChannel } from "./peer.js";

// The screen on show: {device, rfb, close}. Events of a screen that is no longer current are
// ignored, so a closing one cannot overwrite the state of the next.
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

export function endScreen() {
  if (current) show(current, "ended", "screen.screenClosed"); // the parts that follow a live screen close too
  current?.rfb?.disconnect();
  current?.close?.();
  current = null;
}

export async function showScreen(device) {
  endScreen();
  const session = { device };
  current = session;
  $("title").textContent = device.name;
  showView("screen");
  show(session, "connecting", "screen.connecting");
  try {
    const link = await openChannel(device.id, "screen", () => show(session, "ended", "screen.linkClosed"));
    if (current !== session) return link.close(); // left while it was connecting
    // No await between the channel opening and noVNC taking it: the server speaks first, and a
    // message that comes before noVNC listens is lost.
    const rfb = new RFB($("screen"), link.channel);
    sizePicture(rfb);
    // noVNC draws the PC's own pointer, whose shape the PC sends, here at the picture's scale. The
    // dot shows only while that pointer is hidden (no mouse at the PC, or before the first shape).
    scalePointer(rfb);
    rfb.showDotCursor = true;
    rfb.addEventListener("connect", () => {
      // The keyboard goes to the PC at once, on a first open and after "Try again" alike; first,
      // so a dialog the live screen opens (touch/hint.js) hands it back here when it closes.
      if (current === session) rfb.focus({ preventScroll: true });
      show(session, "live", "screen.live");
    });
    rfb.addEventListener("disconnect", () => show(session, "ended", "screen.screenClosed"));
    Object.assign(session, { rfb, close: link.close });
  } catch (error) {
    show(session, "ended", "screen.failed", { reason: reasonOf(error) });
  }
}

export const retryScreen = () => current && showScreen(current.device);

export const focusScreen = () => current?.rfb?.focus();

export const ctrlAltDel = () => current?.rfb?.sendCtrlAltDel(); // the lock screen wants it before typing
