// A PC's "control" channel for as long as a dialog is open: opened as the dialog opens, closed
// with it, so the PC keeps nothing running for a dialog no longer on show.
import { TextError } from "../i18n/text.js";
import { openChannel } from "../screen/peer.js";
import { rpcClient } from "./client.js";

async function openControl(deviceId) {
  let rpc = null;
  const end = () => rpc?.end(new TextError("tools.closed"));
  const link = await openChannel(deviceId, "control", end);
  rpc = rpcClient((line) => link.channel.send(line));
  link.channel.addEventListener("message", ({ data }) => rpc.receive(data));
  link.channel.addEventListener("close", end);
  return { call: rpc.call, close: link.close };
}

/** Resolves with {call(method, params)} once the channel is open. */
export function controlWhileOpen(dialog, deviceId) {
  const opening = openControl(deviceId);
  dialog.addEventListener("close", () => opening.then(({ close }) => close(), () => {}), { once: true });
  return opening;
}
