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
- `pointer/`: the PC's pointer at the picture's scale (the picture's CSS width over the PC's
  pixels), so it looks on the picture as it does on the PC, as a CSS cursor or, on touch screens,
  noVNC's floating canvas. It is redrawn at the screen's device pixels with the browser's best
  smoothing, and again when the picture's box, its pixels or the device pixel ratio change
  (`ResizeObserver`, `MutationObserver`, a `resolution` media query). Never below 14 CSS px (the
  arrow stays about 8 px tall on a phone's fitted picture), never above 128 (Chrome and Firefox
  ignore a bigger cursor image). noVNC 1.7.0 has no public way to size its pointer, so
  `pointer/novnc-cursor.js` alone takes the images its `Cursor` would draw; re-check it when the
  pinned noVNC version changes. noVNC's dot for a hidden pointer keeps its own size.
- `typing/`: typing from a phone, the way noVNC's own client does it: a hidden field the phone's
  keyboard types into, read by how its text changes (on-screen keyboards do not report keys),
  each character sent as its keysym and a new line as Return; a row of keys a phone lacks (Esc,
  Tab, Ctrl/Alt/Win that latch for the next key, arrows, Del, Ctrl+Alt+Del, F1-F12); and the
  view kept above the phone's keyboard (`visualViewport`, `interactive-widget`). A keyboard that
  names its keys (Bluetooth) is read by noVNC's own `Keyboard` on the same field, as noVNC's
  client does (`hardware-keys.js`): it sends each key it names, arrows and F-keys too, and stops
  the event, so the text path sees no change and never sends that key again.
- `devices.js`: the PC list, one card per PC, the connected ones first.
- `app.js`: wires the two views together; opening a screen adds a history entry, so a phone's
  Back button returns to the list. `fullscreen.js`: the full-screen button (hidden where the
  browser has no Fullscreen API, as on iPhone). `api.js`: requests to the hub. `dom.js`: helpers.
- `manage/`: managing PCs. `add-pc.js`: the "add a PC" button: a name, then the hub's one-file
  installer is downloaded (`worker/README.md`) and a dialog shows the one Win+R line that runs it.
  `actions.js`: each card's "more" button: rename, remove (uninstalls MeshLess from the PC), keep
  a PC whose removal is still waiting, or take it off the list. `ask.js`: the one dialog every
  question uses (a native `<dialog>`: Enter confirms, Esc cancels, a refusal shows in it).
  `state.js`: a card's line for a PC: connected or not, being removed, or uninstalled at the PC
  (date and time formatted by i18next in the page's language). `explain.js`: the hub's refusals
  in the page's words. `changed.js`: the event that reloads the list. `manage.css`: its look;
  dialogs open from the bottom on a phone.
- Sign out is a plain link to `/cdn-cgi/access/logout`, Cloudflare Access's own logout path on the
  site's address, which ends the Access session.
- `theme/`: the six palettes, light and dark, and the switcher in the list's header
  (`theme/README.md`). Every colour on the page, the new parts' included, comes from the palette.
- `style.css` (the palette's colors named for the page, buttons), `list.css`, `screen.css`,
  `dialog.css` (the one sheet every dialog uses): plain CSS, no build.
  Text is set in [Rubik](https://fonts.google.com/specimen/Rubik) (Google Fonts, OFL), which has
  Hebrew, Arabic and Cyrillic; the icons are an SVG sprite, `icons.svg`, and `icon.svg` is
  the logo. The CSS works both right-to-left and left-to-right; the remote screen stays `ltr`.

## Languages (`i18n/`)

Hebrew, English, Arabic and Russian, with [i18next](https://www.i18next.com) (MIT, the most used
JavaScript i18n library, plural rules from the browser's `Intl.PluralRules`),
i18next-browser-languagedetector and i18next-http-backend, pinned in `i18n/i18next.js` and loaded
as ES modules from jsDelivr. The texts are `i18n/locales/<language>/<part>.json`, one part per
feature (`page`, `theme`, `control` for the screen's keys and touch, `manage`); a key is looked
up in every part, so code names it the same wherever it lives. English is the fallback.

- The language is the one chosen in the picker (stored in `localStorage`), else the Google
  account's, else the browser's, else English. Only the picker stores a choice.
- Every text lives on its element as `data-i18n` (and `data-i18n-label` for an `aria-label`), so a
  change of language rewrites the page in place and sets `<html lang dir>` (`i18n/text.js`).
  No text of the page is written in code: only key names (Esc, Tab, Ctrl, F1) stay as they are.
  Each value put into a text is bidi-isolated (U+2068/U+2069), so in "מתחבר ל-PC-1..." the dots
  stay after the Latin name.
- The Google account's language comes from `/cdn-cgi/access/get-identity` as `oidc_fields.locale`
  (`i18n/google.js`). Access adds it only when the Google login method lists `locale` under
  "OIDC Claims". Measured in December 2026: with `locale` listed, the method's Test still shows
  `"oidc_fields": {}`, because Google's ID token carries no `locale` claim. So today the browser's
  language decides; the detector stays for the day Google sends it again.
- A new language: its name in `i18n/languages.js` and a `locales/<code>/` folder with every part
  and every key.

The page lives on its own address, behind Cloudflare Access: only people allowed in by Google
sign-in reach it, and the hub checks Access's signed token on every request from it
(`worker/src/access.ts`). The page holds no key of its own. On the hub's other address it is not
served at all.

`keyboard/`: the "all shortcuts to the PC" button. It enters full screen and calls
`navigator.keyboard.lock()` (the Keyboard Lock API, Chrome and Edge only; hidden elsewhere), so
Win, Alt+Tab, Ctrl+W, F5 and Esc go to the PC. The lock holds only in full screen; holding Esc for
two seconds leaves both. On a Windows computer, Ctrl+Alt+Del and Win+L stay with it whatever a
page does (the Ctrl+Alt+Del button sends the first).

The Ctrl+Alt+Del button is what opens the PIN box on a locked PC; plain keys and clicks on
the lock picture do nothing.

Keys from a computer keyboard reach the PC as physical keys (`pipe/README.md`), so the letters
follow the PC's own layout: to type Hebrew, switch the PC's layout (Alt+Shift), not this one.

The screen helper speaks first, so noVNC must take the channel in the same task it opens in:
a message that arrives before anyone listens is lost, and the screen then stays blank.

To look at the layout without a hub, serve `site/` with any static server and answer
`GET /api/devices` with `[{"id": "a1", "name": "pc-1", "online": true, "state": null}]`. To try
the Google language, answer `GET /cdn-cgi/access/get-identity` with `{"oidc_fields": {"locale": "ru"}}`.
