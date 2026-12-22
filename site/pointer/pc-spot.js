// Where the PC's own pointer is, told by RFB's PointerPos pseudo-encoding: a rectangle of no size
// whose x and y are the pointer's, in the pixels of the PC's screen on show. The pipe sends one when
// something other than this page moved the pointer, to a page that lists the encoding. noVNC 1.7.0
// (pinned in index.html) does not know it and has no public way to add an encoding: it lists its
// own in _sendEncodings and reads each rectangle, its header in _FBU, with _handleRect, which
// returns true once the rectangle is read and ends the connection on an encoding it does not know.
// Read this again when the pinned noVNC version changes.
const POINTER_POS = -232;
const EXTENDED_DESKTOP_SIZE = -308; // a view of the PC's monitors; its y is the status
const DONE = 0;

// Calls onSpot with every spot the PC tells, and with null when the PC shows another view, whose
// pixels no earlier spot is in. To be called before noVNC has listed its encodings to the PC.
export function watchPcSpot(rfb, onSpot) {
  const list = rfb._sendEncodings.bind(rfb);
  rfb._sendEncodings = () => {
    const { messages } = rfb.constructor; // shared by every RFB, so changed for this call only
    const write = messages.clientEncodings;
    messages.clientEncodings = (sock, encodings) => write(sock, [...encodings, POINTER_POS]);
    try {
      list();
    } finally {
      messages.clientEncodings = write;
    }
  };
  const read = rfb._handleRect.bind(rfb);
  rfb._handleRect = () => {
    const { encoding, x, y } = rfb._FBU;
    if (encoding === POINTER_POS) {
      onSpot({ x, y });
      return true; // the header is all of it
    }
    const done = read();
    if (done && encoding === EXTENDED_DESKTOP_SIZE && y === DONE) onSpot(null);
    return done;
  };
}
