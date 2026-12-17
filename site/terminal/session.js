// One PC's PowerShell (its "shell" channel) in the terminal view. An ended one does not come back
// by itself: a new channel is a new PowerShell, with nothing of the old one, so the view says it
// ended and offers to start a new one.
import { reasonOf, setText } from "../i18n/text.js";
import { $, showView } from "../lib/dom.js";
import { openChannel } from "../screen/peer.js";
import { keysFrame, sizeFrame } from "./frames.js";
import { showTerm, term } from "./term.js";

// The terminal on show: {device, channel, close}. A closing one cannot change the next one's state.
let current = null;

function show(session, state, key, values = {}) {
  if (current !== session) return;
  $("terminal").dataset.state = state;
  setText($("term-status"), key, { name: session.device.name, ...values });
}

const send = (frame) => current?.channel?.readyState === "open" && current.channel.send(frame);

export const sendKeys = (keys) => send(keysFrame(keys));

term.onData(sendKeys);
term.onResize(({ cols, rows }) => send(sizeFrame(cols, rows)));

// Closed here (back to the list, the page left): closing the channel ends PowerShell on the PC.
export function endTerminal() {
  current?.close?.();
  current = null;
}

function ended(session) {
  if (current !== session || $("terminal").dataset.state === "ended") return;
  session.close();
  show(session, "ended", "terminal.ended");
}

export async function showTerminal(device) {
  endTerminal();
  const session = (current = { device });
  $("term-title").textContent = device.name;
  showView("terminal");
  showTerm($("term-screen"));
  term.reset();
  show(session, "connecting", "terminal.connecting");
  try {
    const link = await openChannel(device.id, "shell", () => ended(session));
    if (current !== session) return link.close(); // left while it was connecting
    Object.assign(session, link);
    // Output is UTF-8 that xterm decodes, a character cut between two messages included.
    link.channel.onmessage = ({ data }) => term.write(typeof data === "string" ? data : new Uint8Array(data));
    link.channel.onclose = () => ended(session);
    show(session, "live", "terminal.live");
    send(sizeFrame(term.cols, term.rows)); // PowerShell starts at 80 by 24
    term.focus();
  } catch (error) {
    show(session, "ended", "terminal.failed", { reason: reasonOf(error) });
  }
}

export const startAgain = () => current && showTerminal(current.device);
