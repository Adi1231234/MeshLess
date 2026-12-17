// The one file that reaches into noVNC for the PC's monitors, because noVNC 1.7.0 (pinned in
// index.html) reads ExtendedDesktopSize (-308) and resizes, but keeps only its first screen's id
// and tells the page nothing. RFB parses each such rectangle in `_handleExtendedDesktopSize()`,
// with the rectangle's x (reason), y (status), width and height in `_FBU` and its data on the
// receive queue of `_sock` (core/websock.js), which returns false until all of it has come. Read
// this again when the pinned noVNC version changes.
import { layoutBytes, readScreens, writeSetDesktopSize } from "./wire.js";

// Calls onLayout({reason, status, width, height, screens}) with each ExtendedDesktopSize rectangle,
// once noVNC has acted on it (resized the picture, or kept it for a refused request).
export function hookDesktopSize(rfb, onLayout) {
  const handle = rfb._handleExtendedDesktopSize.bind(rfb);
  rfb._handleExtendedDesktopSize = () => {
    const sock = rfb._sock;
    const size = sock.rQlen() >= 1 ? layoutBytes(sock.rQpeek8()) : Infinity;
    const data = sock.rQlen() >= size ? sock.rQpeekBytes(size) : null;
    const { x: reason, y: status, width, height } = rfb._FBU;
    if (!handle()) return false; // more of it still to come; noVNC calls again
    onLayout({ reason, status, width, height, screens: readScreens(data) });
    return true;
  };
}

// Asks the PC for a view: SetDesktopSize, which noVNC sends itself only for resizeSession (kept
// off: it would ask for the browser window's size) and only with one screen.
export const askDesktopSize = (rfb, view) => writeSetDesktopSize(rfb._sock, view);
