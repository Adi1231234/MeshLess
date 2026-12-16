# site: the web page

A page served by the hub (`worker/wrangler.jsonc`, `assets`) that lists the PCs and shows one
PC's screen. The browser connects to the PC directly over WebRTC; the hub only introduces them.

- `peer.js`: the direct connection, with the same messages as `meshless-pipe forward`, and one
  data channel labelled `screen`: the PC starts a screen helper for it (`pipe/internal/screen`).
- `app.js`: the PC list and [noVNC](https://github.com/novnc/noVNC) (1.7.0, loaded as an ES
  module from jsDelivr), which takes the data channel in place of a WebSocket.

The page lives on its own address, behind Cloudflare Access: only people allowed in by Google
sign-in reach it, and the hub checks Access's signed token on every request from it
(`worker/src/access.ts`). The page holds no key of its own. On the hub's other address it is not
served at all.

The Ctrl+Alt+Del button is what opens the PIN box on a locked PC; plain keys and clicks on
the lock picture do nothing.

The screen helper speaks first, so noVNC must take the channel in the same task it opens in:
a message that arrives before anyone listens is lost, and the screen then stays blank.
