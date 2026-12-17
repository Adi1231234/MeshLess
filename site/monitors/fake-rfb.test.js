// Not a test of its own: the monitors' FramebufferUpdates recorded from the pipe's own encoder
// (pipe/internal/screen/desktop_layout.go) for monitors placed left of and above the main one, and
// a noVNC RFB as far as the monitors' hook goes.
import { askDesktopSize, hookDesktopSize } from "./novnc-desktop.js";
import { monitorViews } from "./views.js";

// Two: the main 1920x1080 at 0,0 and a 1280x1024 at -1280,56. All is 3200x1080.
export const twoAll = [0,0,0,1, 0,0,0,0,12,128,4,56,255,255,254,204, 2,0,0,0,
  0,0,0,1,5,0,0,0,7,128,4,56,0,0,0,0, 0,0,0,2,0,0,0,56,5,0,4,0,0,0,0,0];
// Three: the main 2560x1440 at 0,0, a 1920x1080 at -1920,-200, a turned 1080x1920 at 2560,-300.
export const threeAll = [0,0,0,1, 0,0,0,0,21,184,7,128,255,255,254,204, 3,0,0,0,
  0,0,0,1,7,128,1,44,10,0,5,160,0,0,0,0, 0,0,0,2,0,0,0,100,7,128,4,56,0,0,0,0,
  0,0,0,3,17,128,0,0,4,56,7,128,0,0,0,0];
// The answer to a request for monitor 3 alone (reason 1, status 0), and a "no" while on it (status 3).
export const threeOn3 = [0,0,0,1, 0,1,0,0,4,56,7,128,255,255,254,204, 1,0,0,0, 0,0,0,3,0,0,0,0,4,56,7,128,0,0,0,0];
export const refusedOn3 = [0,0,0,1, 0,1,0,3,4,56,7,128,255,255,254,204, 1,0,0,0, 0,0,0,3,0,0,0,0,4,56,7,128,0,0,0,0];

// Big-endian bytes, and a FramebufferUpdate of one -308 rectangle made the way the pipe makes it.
export const be = (n, size) => Array.from({ length: size }, (_, i) => (n >>> (8 * (size - 1 - i))) & 255);
const words = (...numbers) => numbers.flatMap((n) => be(n, 2));
export function update(reason, status, width, height, screens) {
  return [0, 0, ...words(1, reason, status, width, height), ...be(-308, 4), screens.length, 0, 0, 0,
    ...screens.flatMap((s) => [...be(s.id, 4), ...words(s.x, s.y, s.width, s.height), 0, 0, 0, 0])];
}
export const alone = (reason, status, id, width, height) =>
  update(reason, status, width, height, [{ id, x: 0, y: 0, width, height }]);

// A noVNC RFB as far as the hook goes: its queue (core/websock.js), its rectangle and its handler,
// which like noVNC's waits for the whole rectangle and keeps the size unless it is a refusal.
function fakeRfb() {
  let [sent, queue] = [[], []];
  const push = (size) => (n) => sent.push(...be(n, size));
  const sock = {
    rQlen: () => queue.length, rQpeek8: () => queue[0], rQpeekBytes: (n) => Uint8Array.from(queue.slice(0, n)),
    sQpush8: push(1), sQpush16: push(2), sQpush32: push(4), flush: () => sent.push("flush"),
  };
  const rfb = { _sock: sock, _FBU: {}, sizes: [], sent };
  rfb._handleExtendedDesktopSize = function () {
    if (queue.length < 4 || queue.length < 4 + 16 * queue[0]) return false;
    queue = queue.slice(4 + 16 * queue[0]);
    if (this._FBU.x !== 1 || this._FBU.y === 0) this.sizes.push([this._FBU.width, this._FBU.height]);
    return true;
  };
  // Hands noVNC one update in two pieces, as a data channel may: the rectangle's data comes later.
  rfb.receive = (bytes) => {
    const word = (at) => (bytes[at] << 8) | bytes[at + 1];
    Object.assign(rfb._FBU, { x: word(4), y: word(6), width: word(8), height: word(10) });
    queue = bytes.slice(16, 20);
    const first = rfb._handleExtendedDesktopSize();
    queue = bytes.slice(16);
    return [first, rfb._handleExtendedDesktopSize()];
  };
  return rfb;
}

export function follow() {
  const rfb = fakeRfb();
  const [views, notices] = [monitorViews(), []];
  hookDesktopSize(rfb, (message) => notices.push(views.take(message)));
  return { rfb, views, notices, ask: (choice) => askDesktopSize(rfb, views.ask(choice)) };
}
