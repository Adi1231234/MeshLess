// The PC sends the SFTP stream in data channel messages of up to 16 KB as it reads them, not one
// packet each (pipe/internal/bridge): a packet may be split over messages, or share one. This
// cuts the stream back into packets by their length prefix.
const MAX_PACKET = 1024 * 1024; // far above any reply (a read answers 32 KB at most)

/** A function to give each message to; it calls `onPacket` with each whole packet (no length). */
export function framer(onPacket) {
  let held = new Uint8Array(0);
  return (message) => {
    const data = new Uint8Array(message);
    let bytes = data;
    if (held.length) {
      bytes = new Uint8Array(held.length + data.length);
      bytes.set(held);
      bytes.set(data, held.length);
    }
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let at = 0;
    while (bytes.length - at >= 4) {
      const length = view.getUint32(at);
      if (length > MAX_PACKET) throw new Error(`SFTP packet of ${length} bytes`);
      if (bytes.length - at - 4 < length) break;
      onPacket(bytes.subarray(at + 4, at + 4 + length));
      at += 4 + length;
    }
    held = bytes.slice(at);
  };
}
