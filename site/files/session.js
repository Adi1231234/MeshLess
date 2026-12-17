// The files of one PC: its `files` channel (docs/protocol.md, "The site's channels") with the SFTP
// client on it. What the PC sends comes in pieces of its own size; the client puts packets
// together from them (sftp/framer.js).
import { TextError } from "../i18n/text.js";
import { openChannel } from "../screen/peer.js";
import { SftpClient } from "./sftp/client.js";

/** Resolves with {client, close} once the PC said hello. `onLost` is called once if the channel
 *  ends before `close`; every request still waiting then fails. */
export async function connect(deviceId, onLost) {
  let client = null;
  let over = false;
  const end = (lost) => {
    if (over) return;
    over = true;
    client?.end(new TextError("files.error.lost"));
    if (lost) onLost();
  };
  const link = await openChannel(deviceId, "files", () => end(true));
  client = new SftpClient((bytes) => link.channel.send(bytes));
  link.channel.onmessage = ({ data }) => client.receive(new Uint8Array(data));
  link.channel.onclose = () => end(true);
  const close = () => {
    end(false);
    link.close();
  };
  try {
    await client.init();
  } catch (error) {
    close();
    throw error;
  }
  return { client, close };
}
