// The files of one PC: its `files` channel (docs/protocol.md, "The site's channels") with the SFTP
// client on it, and on the same connection a `control` channel, only to ask for its drives. What
// the PC sends comes in pieces of its own size; the client puts packets together from them
// (sftp/framer.js).
import { TextError } from "../i18n/text.js";
import { callsOver } from "../rpc/control.js";
import { openChannel } from "../screen/peer.js";
import { drives } from "./disks.js";
import { SftpClient } from "./sftp/client.js";

/** Resolves with {client, disks, close} once the PC said hello and named its drives. `onLost` is
 *  called once if the channel ends before `close`; every request still waiting then fails. */
export async function connect(deviceId, onLost) {
  let client = null;
  let control = null;
  let over = false;
  const end = (lost) => {
    if (over) return;
    over = true;
    const error = new TextError("files.error.lost");
    client?.end(error);
    control?.end(error);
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
    const channel = link.another("control");
    control = callsOver(channel);
    const [disks] = await Promise.all([drives(control), client.init()]);
    channel.close();
    return { client, disks, close };
  } catch (error) {
    close();
    throw error;
  }
}
