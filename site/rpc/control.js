// Calls over a PC's "control" channel (docs/protocol.md): on a connection already there, or on one
// of its own for as long as a dialog is open, so the PC keeps nothing running for a dialog no
// longer on show.
import { TextError } from "../i18n/text.js";
import { openChannel } from "../screen/peer.js";
import { rpcClient } from "./client.js";

/** An rpcClient over `channel`: a call made while it still opens goes out once it is open. */
export function callsOver(channel) {
  const rpc = rpcClient((line) => {
    if (channel.readyState !== "connecting") return channel.send(line);
    channel.addEventListener("open", () => channel.send(line), { once: true });
  });
  channel.addEventListener("message", ({ data }) => rpc.receive(data));
  channel.addEventListener("close", () => rpc.end(new TextError("tools.closed")));
  return rpc;
}

async function openControl(deviceId) {
  let rpc = null;
  const end = () => rpc?.end(new TextError("tools.closed"));
  const link = await openChannel(deviceId, "control", end);
  rpc = callsOver(link.channel);
  return { call: rpc.call, close: link.close };
}

/** Resolves with {call(method, params)} once the channel is open. */
export function controlWhileOpen(dialog, deviceId) {
  const opening = openControl(deviceId);
  dialog.addEventListener("close", () => opening.then(({ close }) => close(), () => {}), { once: true });
  return opening;
}
