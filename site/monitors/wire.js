// The screens of RFB's ExtendedDesktopSize and SetDesktopSize (docs/protocol.md, "The screen's
// monitors"): each 16 bytes, big-endian: u32 id, u16 x, u16 y, u16 width, u16 height, u32 flags.

// The bytes of ExtendedDesktopSize's data that hold `count` screens: u8 count, 3 bytes of padding.
export const layoutBytes = (count) => 4 + 16 * count;

// The screens of ExtendedDesktopSize's data, read from its first byte (the count).
export function readScreens(bytes) {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return Array.from({ length: data.getUint8(0) }, (_, i) => {
    const at = 4 + 16 * i;
    return {
      id: data.getUint32(at), x: data.getUint16(at + 4), y: data.getUint16(at + 6),
      width: data.getUint16(at + 8), height: data.getUint16(at + 10),
    };
  });
}

// SetDesktopSize (message 251) asking for a picture of width by height made of `screens`, on
// noVNC's socket (sQpush8/16/32 and flush, as noVNC's own RFB.messages write it).
export function writeSetDesktopSize(sock, { width, height, screens }) {
  sock.sQpush8(251);
  sock.sQpush8(0);
  sock.sQpush16(width);
  sock.sQpush16(height);
  sock.sQpush8(screens.length);
  sock.sQpush8(0);
  for (const screen of screens) {
    sock.sQpush32(screen.id);
    sock.sQpush16(screen.x);
    sock.sQpush16(screen.y);
    sock.sQpush16(screen.width);
    sock.sQpush16(screen.height);
    sock.sQpush32(0); // flags
  }
  sock.flush();
}
