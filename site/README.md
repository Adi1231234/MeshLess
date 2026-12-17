# site: the web page

A page served by the hub (`worker/wrangler.jsonc`, `assets`) that lists the PCs and shows one
PC's screen. The browser connects to the PC directly over WebRTC; the hub only introduces them.

- `peer.js`: the direct connection, with the same messages as `MeshLess-pipe forward`, and one
  data channel labelled `screen`: the PC starts a screen helper for it (`pipe/internal/screen`).
- `screen.js`: one PC's screen through [noVNC](https://github.com/novnc/noVNC) (1.7.0, loaded as
  an ES module from jsDelivr; the import map in `index.html` pins the version for every
  `novnc/...` import), which takes the data channel in place of a WebSocket.
- `touch/`: using a screen with a finger (shown only for `pointer: coarse`): a button between
  the picture fitted whole (the default: the whole desktop in view, and every gesture, one-finger
  drag included, goes to the PC, as the common remote-desktop apps start) and real size, where
  one finger moves the picture (noVNC's clip + drag viewport); a bar that folds away; a one-time
  list of noVNC's gestures. noVNC sends a pinch to the PC as Ctrl+wheel and has no local zoom.
- `typing/`: typing from a phone, the way noVNC's own client does it: a hidden field the phone's
  keyboard types into, read by how its text changes (on-screen keyboards do not report keys),
  each character sent as its keysym and a new line as Return; a row of keys a phone lacks (Esc,
  Tab, Ctrl/Alt/Win that latch for the next key, arrows, Del, Ctrl+Alt+Del, F1-F12); and the
  view kept above the phone's keyboard (`visualViewport`, `interactive-widget`).
- `devices.js`: the PC list, one card per PC, the connected ones first.
- `app.js`: wires the two views together; opening a screen adds a history entry, so a phone's
  Back button returns to the list. `fullscreen.js`: the full-screen button (hidden where the
  browser has no Fullscreen API, as on iPhone). `api.js`: requests to the hub. `dom.js`: helpers.
- `style.css` (colors, buttons, light and dark), `list.css`, `screen.css`: plain CSS, no build.
  Text is set in [Rubik](https://fonts.google.com/specimen/Rubik) (Google Fonts, OFL), which has
  Hebrew; the icons are a small SVG sprite in `index.html`, `icon.svg` is the logo.

The page lives on its own address, behind Cloudflare Access: only people allowed in by Google
sign-in reach it, and the hub checks Access's signed token on every request from it
(`worker/src/access.ts`). The page holds no key of its own. On the hub's other address it is not
served at all.

The Ctrl+Alt+Del button is what opens the PIN box on a locked PC; plain keys and clicks on
the lock picture do nothing.

The screen helper speaks first, so noVNC must take the channel in the same task it opens in:
a message that arrives before anyone listens is lost, and the screen then stays blank.

To look at the layout without a hub, serve `site/` with any static server and answer
`GET /api/devices` with `[{"id": "a1", "name": "pc-1", "online": true}]`.
