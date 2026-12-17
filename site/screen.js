// One PC's screen: noVNC over a direct data channel, in a view of its own.
import RFB from "novnc/core/rfb.js"; // noVNC 1.7.0, pinned by the import map in index.html
import { hub } from "./api.js";
import { $, showView } from "./dom.js";
import { openChannel } from "./peer.js";
import { sizePicture } from "./touch/zoom.js";

// The screen on show: {device, rfb, close}. Events of a screen that is no longer current are
// ignored, so a closing one cannot overwrite the state of the next.
let current = null;

// The viewer's state (connecting, live, ended) is also told as a "screenstate" event, for the
// parts that act only on a live screen.
function show(session, state, text) {
  if (current !== session) return;
  $("viewer").dataset.state = state;
  $("status").textContent = text;
  for (const button of document.querySelectorAll("[data-live]")) button.disabled = state !== "live";
  $("viewer").dispatchEvent(new CustomEvent("screenstate", { detail: state }));
}

export const currentRfb = () => current?.rfb;

export function endScreen() {
  if (current) show(current, "ended", ""); // the parts that follow a live screen close too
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
  show(session, "connecting", `מתחבר ל-${device.name}...`);
  try {
    const link = await openChannel(hub, device.id, "screen", () => show(session, "ended", `החיבור ל-${device.name} נסגר`));
    if (current !== session) return link.close(); // left while it was connecting
    // No await between the channel opening and noVNC taking it: the server speaks first, and a
    // message that comes before noVNC listens is lost.
    const rfb = new RFB($("screen"), link.channel);
    sizePicture(rfb);
    rfb.showDotCursor = true; // the picture has no mouse pointer of its own
    rfb.addEventListener("connect", () => show(session, "live", device.name));
    rfb.addEventListener("disconnect", () => show(session, "ended", `המסך של ${device.name} נסגר`));
    Object.assign(session, { rfb, close: link.close });
  } catch (error) {
    show(session, "ended", `לא הצלחתי להתחבר ל-${device.name}. ${error.message}`);
  }
}

export const retryScreen = () => current && showScreen(current.device);

export const ctrlAltDel = () => current?.rfb?.sendCtrlAltDel(); // the lock screen wants it before typing
