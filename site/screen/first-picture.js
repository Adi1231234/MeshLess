// The one file that reaches into noVNC for the first picture, because noVNC 1.7.0 (pinned in
// index.html) says "connect" once the PC and the page have shaken hands, before any of the PC's
// picture, and has no event for a picture. RFB reads every update with _framebufferUpdate, which
// returns true once the whole update is read; of its rectangles, those of the picture (not a
// pointer, a size or a name) go through _handleDataRect, true once one is read. Its Display has
// drawn all it was given once flush() resolves.
// Read this again when the pinned noVNC version changes.

// Calls `then` once the first update with some of the picture is on the page.
export function onFirstPicture(rfb, then) {
  let picture = false;
  const readRect = rfb._handleDataRect.bind(rfb);
  rfb._handleDataRect = () => {
    const read = readRect();
    picture ||= read;
    return read;
  };
  const readUpdate = rfb._framebufferUpdate.bind(rfb);
  rfb._framebufferUpdate = () => {
    const read = readUpdate();
    if (read && picture) {
      delete rfb._handleDataRect; // noVNC's own again: once is all that is needed
      delete rfb._framebufferUpdate;
      rfb._display.flush().then(then);
    }
    return read;
  };
}
