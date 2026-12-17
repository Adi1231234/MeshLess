# site: the web page

A page served by the hub (`worker/wrangler.jsonc`, `assets`) that lists the PCs and shows one
PC's screen. The browser connects to the PC directly over WebRTC; the hub only introduces them.

- `peer.js`: the direct connection, with the same messages as `MeshLess-pipe forward`, and one
  data channel labelled `screen`: the PC starts a screen helper for it (`pipe/internal/screen`).
- `screen.js`: one PC's screen through [noVNC](https://github.com/novnc/noVNC) (1.7.0, loaded as
  an ES module from jsDelivr), which takes the data channel in place of a WebSocket.
- `devices.js`: the PC list, one card per PC, the connected ones first.
- `app.js`: wires the two views together; opening a screen adds a history entry, so a phone's
  Back button returns to the list. `fullscreen.js`: the full-screen button (hidden where the
  browser has no Fullscreen API, as on iPhone). `api.js`: requests to the hub. `dom.js`: helpers.
- `theme/`: the six palettes, light and dark, and the switcher in the list's header
  (`theme/README.md`).
- `style.css` (the palette's colors named for the page, buttons), `list.css`, `screen.css`: plain CSS, no build.
  Text is set in [Rubik](https://fonts.google.com/specimen/Rubik) (Google Fonts, OFL), which has
  Hebrew, Arabic and Cyrillic; the icons are a small SVG sprite in `index.html`, `icon.svg` is
  the logo. The CSS works both right-to-left and left-to-right; the remote screen stays `ltr`.

## Languages (`i18n/`)

Hebrew, English, Arabic and Russian, with [i18next](https://www.i18next.com) (MIT, the most used
JavaScript i18n library, plural rules from the browser's `Intl.PluralRules`),
i18next-browser-languagedetector and i18next-http-backend, pinned in `i18n/i18next.js` and loaded
as ES modules from jsDelivr. The texts are `i18n/locales/<language>.json`; English is the fallback.

- The language is the one chosen in the picker (stored in `localStorage`), else the Google
  account's, else the browser's, else English. Only the picker stores a choice.
- Every text lives on its element as `data-i18n` (and `data-i18n-label` for an `aria-label`), so a
  change of language rewrites the page in place and sets `<html lang dir>` (`i18n/text.js`).
  Each value put into a text is bidi-isolated (U+2068/U+2069), so in "מתחבר ל-PC-1..." the dots
  stay after the Latin name.
- The Google account's language comes from `/cdn-cgi/access/get-identity` as `oidc_fields.locale`
  (`i18n/google.js`). Access adds it only when the Google login method lists `locale` under
  "OIDC Claims". Measured in December 2026: with `locale` listed, the method's Test still shows
  `"oidc_fields": {}`, because Google's ID token carries no `locale` claim. So today the browser's
  language decides; the detector stays for the day Google sends it again.
- A new language: its name in `i18n/languages.js` and a `locales/<code>.json` with every key.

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
`GET /api/devices` with `[{"id": "a1", "name": "pc-1", "online": true}]`. To try the Google
language, answer `GET /cdn-cgi/access/get-identity` with `{"oidc_fields": {"locale": "ru"}}`.
