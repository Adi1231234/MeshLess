// The drives of a PC, from its `control` channel's `info` (docs/protocol.md): one JSON-RPC call
// on a channel of its own, closed once answered. The answer may come in several messages; it
// ends at its newline.
import { TextError } from "../i18n/text.js";
import { openChannel } from "../screen/peer.js";

function call(channel, method) {
  const decoder = new TextDecoder();
  let text = "";
  return new Promise((resolve, reject) => {
    channel.onmessage = ({ data }) => {
      text += typeof data === "string" ? data : decoder.decode(data, { stream: true });
      const end = text.indexOf("\n");
      if (end < 0) return;
      const { result, error } = JSON.parse(text.slice(0, end));
      error ? reject(new Error(error.message)) : resolve(result);
    };
    channel.onclose = () => reject(new TextError("files.error.lost"));
    channel.send(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method })}\n`);
  });
}

/** Resolves with the PC's drives, [{path ("C:"), total, free}], by their letter. */
export async function drives(deviceId) {
  const link = await openChannel(deviceId, "control", () => {});
  try {
    const { disks } = await call(link.channel, "info");
    return disks.toSorted((a, b) => a.path.localeCompare(b.path));
  } finally {
    link.close();
  }
}
