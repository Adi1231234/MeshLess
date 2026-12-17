// One PC's screen: noVNC over a direct data channel, in a view of its own.
import RFB from "https://cdn.jsdelivr.net/npm/@novnc/novnc@1.7.0/core/rfb.js";
import { hub } from "./api.js";
import { $, showView } from "./dom.js";
import { reasonOf, setText } from "./i18n/text.js";
import { openChannel } from "./peer.js";

// The screen on show: {device, rfb, close}. Events of a screen that is no longer current are
// ignored, so a closing one cannot overwrite the state of the next.
let current = null;

function show(session, state, key, values) {
  if (current !== session) return;
  $("viewer").dataset.state = state;
  setText($("status"), key, { name: session.device.name, ...values });
  $("cad").disabled = state !== "live";
}

export function endScreen() {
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
    const link = await openChannel(hub, device.id, "screen", () => show(session, "ended", "screen.linkClosed"));
    if (current !== session) return link.close(); // left while it was connecting
    // No await between the channel opening and noVNC taking it: the server speaks first, and a
    // message that comes before noVNC listens is lost.
    const rfb = new RFB($("screen"), link.channel);
    rfb.scaleViewport = true;
    // noVNC draws the PC's own pointer, whose shape the PC sends. The dot shows only while that
    // pointer is hidden (no mouse at the PC, or before the first shape comes).
    rfb.showDotCursor = true;
    rfb.addEventListener("connect", () => show(session, "live", "screen.live"));
    rfb.addEventListener("disconnect", () => show(session, "ended", "screen.screenClosed"));
    Object.assign(session, { rfb, close: link.close });
  } catch (error) {
    show(session, "ended", "screen.failed", { reason: reasonOf(error) });
  }
}

export const retryScreen = () => current && showScreen(current.device);

export const focusScreen = () => current?.rfb?.focus();

export const ctrlAltDel = () => current?.rfb?.sendCtrlAltDel(); // the lock screen wants it before typing
