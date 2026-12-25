# site: the web page

A page served by the hub (`worker/wrangler.jsonc`, `assets`) that lists the PCs and shows one
PC's screen. The browser connects to the PC directly over WebRTC; the hub only introduces them.

- `screen/`: one PC's screen. `peer.js`: the direct connection, with the same messages as
  `MeshLess-pipe forward`, and one data channel labelled `screen`: the PC starts a screen helper
  for it (`pipe/internal/screen`). `screen.js`: the screen through
  [noVNC](https://github.com/novnc/noVNC) (1.7.0, loaded as an ES module from jsDelivr; the
  import map in `index.html` pins the version for every `novnc/...` import, and for the pipe's
  keysym table, `pipe/internal/screen/input/keysyms.txt`), which takes the data
  channel in place of a WebSocket. A screen that ends by itself (the PC's pipe restarted for an
  update, the network dropped) says it is reconnecting and comes back on its own
  (`reconnect.js`, `come-back.js`): it tries again when the list the hub pushes (`list/live.js`)
  shows the PC connected anew, or when the page's socket to the hub opens again (this computer's
  network came back). When only the direct path dropped and the PC never left the hub, it tries
  again through the same connection after 1, 2, 4 and then every 8 seconds. A try through a
  connection the PC has since left is cancelled as soon as the list shows the newer one, so it
  does not hold the screen until its own 20 s run out (`peer.js` takes a signal). A PC removed or uninstalled is not waited for, and after
  three minutes the screen gives up with its message and Try again. `fullscreen.js`: the full-screen button (hidden where the
  browser has no Fullscreen API, as on iPhone). `screen.css`: the view's look. `keep-focus.js`: the
  keyboard stays with the PC: after any of the view's buttons acts (Ctrl+Alt+Del, the Windows-key
  sheet, the picture size, full screen...) the focus goes back to the screen, and the screen takes
  it each time it connects (Try again too). The screen says it is connected only once the PC's
  first picture is on show (`first-picture.js`), not at noVNC's "connect", which comes before it. The bar puts the way back and the PC's name first;
  when the buttons do not fit beside the name they take a line of their own. `view.js`: the
  view's code as one module (noVNC, `keyboard/`, `touch/`, `typing/`, `pointer/`, `win-key/`,
  `monitors/`),
  which wires its controls when imported (below, "Loading").
- `touch/`: using a screen with a finger (shown only for `pointer: coarse`): a button between
  the picture fitted whole (the default: the whole desktop in view, and every gesture, one-finger
  drag included, goes to the PC, as the common remote-desktop apps start) and real size, where
  one finger moves the picture (noVNC's clip + drag viewport); a bar that folds away; a one-time
  list of noVNC's gestures. noVNC sends a pinch to the PC as Ctrl+wheel and has no local zoom.
- `pointer/`: the PC's pointer at the picture's scale (the picture's CSS width over the PC's
  pixels), so it looks on the picture as it does on the PC, as a CSS cursor or, on touch screens
  (where noVNC would float its own canvas only under a finger), a canvas of ours on the picture at
  the last spot the page sent the PC or the PC told since, following the picture as it moves
  (`drawn.js`, `place.js`). It is redrawn at the screen's device pixels with the browser's best
  smoothing, and again when the picture's box, its pixels or the device pixel ratio change
  (`ResizeObserver`, `MutationObserver`, a `resolution` media query). Never below 14 CSS px (the
  arrow stays about 8 px tall on a phone's fitted picture), never above 128 (Chrome and Firefox
  ignore a bigger cursor image). noVNC 1.7.0 has no public way to size its pointer, so
  `pointer/novnc-cursor.js` alone takes the images its `Cursor` would draw; re-check it when the
  pinned noVNC version changes. noVNC's dot for a hidden pointer keeps its own size. When
  someone at the PC moves its mouse, the PC tells where (RFB's PointerPos pseudo-encoding, -232,
  which noVNC does not know; `pc-spot.js` lists it and reads it) and the pointer is drawn there,
  also on a computer with a mouse, whose own cursor hides over the picture meanwhile
  (`pointer.css`), until the person here moves theirs on the picture. A PC whose pipe is too old
  to tell shows the pointer only where this page last put it.
- `typing/`: typing from a phone, the way noVNC's own client does it: a hidden field the phone's
  keyboard types into, read by how its text changes (on-screen keyboards do not report keys),
  each character sent as its keysym and a new line as Return; a row of keys a phone lacks (Esc,
  Tab, Ctrl/Alt/Win that latch for the next key, arrows, Del, Ctrl+Alt+Del, F1-F12); and the
  view kept above the phone's keyboard (`visualViewport`, `interactive-widget`). A keyboard that
  names its keys (Bluetooth) is read by noVNC's own `Keyboard` on the same field, as noVNC's
  client does (`hardware-keys.js`): it sends each key it names, arrows and F-keys too, and stops
  the event, so the text path sees no change and never sends that key again.
- `clipboard/`: copy and paste with the PC, text in both directions (Hebrew and every other
  script, several lines), over noVNC's own extended clipboard (`docs/protocol.md`). Ctrl+V in the
  screen (`ctrl-v.js`) is kept from noVNC while the browser pastes: its `paste` event hands the
  page the clipboard's text with no permission asked, the text goes to the PC
  (`clipboardPasteFrom`), and only then does noVNC get the key, made again with the same fields
  (`paste-key.js`), so the PC pastes the new text. Where no `paste` event comes (Ctrl+V on a Mac)
  the clipboard is read (`navigator.clipboard.readText`), which Chrome asks permission for once
  and Firefox and Safari confirm with a Paste button; refused, a note says how to allow it
  (`read-local.js`). On a phone the typing field's own Paste, or the Paste key in the keys row,
  sends the text and presses Ctrl+V (`phone.js`). Text copied on the PC is written to this
  computer's clipboard (`from-pc.js`) at once while the page has the focus, otherwise at its
  next focus, key or click. This computer's clipboard goes to the PC only on a paste the person
  made. Cmd+V on a Mac stays noVNC's: Cmd is the PC's Windows key there.
- `list/`: the PC list, one card per PC, the connected ones first (`devices.js`, `list.css`); a
  column is at least 400px wide, so a card leaves a Windows computer name room to show whole.
  Until it comes, grey skeleton cards hold its place, as many as it had last time in this browser
  (`skeleton.js`), so the cards then fill them one for one and the list does not grow or shrink
  as it appears (three skeleton cards that became two made it jump); a list that fails to come
  takes them away. The first cards take the place of the skeleton cards as they are; a new list
  (the refresh button, or one the hub pushed) keeps every card whose PC did not change, and only
  a PC added later rises in, so the list never blinks. A new list cancels a request still
  waiting, whose older answer would otherwise draw the list as it was. `live.js`: the hub pushes
  the list each time a PC connects, disconnects, or is added, renamed or removed, and each new log
  entry (`GET /ws/watch`, `docs/protocol.md`), and the whole list each time the socket opens.
  `socket.js` (tested in node): a dropped socket comes back after 1 s, doubling to 30 s, and at
  once when the tab is shown again or the browser is back on a network (`online`), where a socket
  left from before is replaced even if it still says it is open. Nothing on the page asks for the
  list again by itself.
- `events/`: the activity log, what the hub recorded of each PC and who did it (the person's
  email, Claude through the MCP, or the PC itself), newest first, of every PC or of one picked
  (`GET /api/events`, 50 at a time with "Show older"). `log.js`: the view; an entry the hub
  pushes goes on top at once, and a terminal or screen the PC says it opened takes the place of
  its session's entry. `entry.js`: one row. `what.js`: each entry type's words, and
  `reported.js` those of what a PC reports of itself (a command's result and time, a file's path
  and size), an event it does not know by its name (both tested in node); a hub version id shows
  its first 8 characters, the whole one on hover (`title`, as a file's long name). `events.css`:
  rows in a column grid, stacked on a phone.
- `tools/`, `terminal/`, `details/`, `message/`, `power/`: a connected PC's tools, first in its
  menu (the card's "more" button, and the same button on its screen's and terminal's bars,
  `tools/menu.js`), over the PC's `shell` and `control` channels (`docs/protocol.md`).
  `rpc/`: JSON-RPC 2.0 over a data channel, one JSON per line (`client.js`, tested in node);
  `control.js` makes those calls over a `control` channel, one it opens for as long as a dialog is
  open or one of a connection already there (the files view's).
  `tools/sheet.js`: what the three dialogs share (the PC's name in the title, a status line, the
  channel; an answer that comes after the dialog closed changes nothing).
  `terminal/`: the PC's PowerShell in a view of its own (`#term=<id>`), with
  [xterm.js](https://xtermjs.org) 6.0.0 and its fit addon 0.11.0 (MIT), served from `xterm/` (the
  npm packages' ES module builds less their source map line) and imported only when a terminal
  opens. Every size change of the view is sent to the PC (`frames.js`, ttyd's framing). Copy
  and paste as in Windows Terminal (`clipboard.js`), a row of Esc, Tab, Ctrl+C and arrows on a
  touch screen (`keys.js`). A channel that ended is not opened again by itself: a new one is a
  new PowerShell, so the view offers it. xterm.js has no bidi, so a Hebrew or Arabic line shows
  its letters in typing order, as the Windows console does.
  `details/`: the PC's `info` (sizes and uptime formatted by i18next in the page's language,
  `format.js` and `rows.js`, tested in node; a size's unit is a page text, `units` in
  `page.json`, so each language writes every unit one way, and the files view uses the same
  `bytes`) and the MeshLess version from the list.
  `message/`: a message box on the PC's screen. `power/`: restart, shut down or sleep, in two
  steps: the PC's plan (who is signed in, in how many seconds) is shown first, and only Confirm
  sends it again with `"confirm": true`.
- `files/`: a connected PC's files in a view of their own (`#files=<id>`, "Files" in the PC's
  menu), over its `files` channel, SFTP version 3 with no SSH around it (`docs/protocol.md`).
  No well-known browser SFTP client takes a bare packet stream: `ssh2` and `ssh2-sftp-client`
  run only in Node (sockets, `fs`), and `sftp-ws` is unmaintained and brings its own server, so
  `sftp/` is a small client of only the requests used (`codec.js`, `framer.js`, `client.js`),
  with streamed `download.js` and `upload.js` (many requests in flight; an upload goes to
  `<target>.<8 hex>.meshless-part` and is renamed over the target with
  `posix-rename@openssh.com` only once whole), all tested in node against a fake PC.
  `browse/`: the drive picker (`info`'s `disks`, `disks.js`, over a `control`
  channel on the same connection), the folder's crumbs and its rows, sorted by
  name, size or date (`path.js` and `sort.js`, tested in node).
  `edit/`: a row's menu (download, rename, delete), a new folder, and a folder deleted with
  everything in it; a name Windows refuses, or one taken in another case, is told before it is
  sent (`names.js`, tested in node). `transfer/`: uploads from the two buttons or dropped files
  and folders (a name already there asks first), downloads saved straight to disk where the
  browser has `showSaveFilePicker` and as one Blob elsewhere, and a panel with each transfer's
  progress and Cancel. Leaving the view ends the channel and every transfer.
- `app.js`: wires the views together. The address names the view on show (`lib/route.js`:
  `#pc=<id>` for a screen, `#term=<id>` for a terminal, `#files=<id>` for a PC's files, `#log=` for every PC's log and
  `#log=<id>` for one PC's, nothing for the list), and only it: opening a view adds a history entry, so Back returns to
  the list, Forward opens it again, and a reload shows it again (a screen reconnects). A PC that is not listed or cannot be opened leaves the list in its place. It imports `screen/view.js` only once the list is on show.
  Leaving the page (a closed tab) ends the screen, the terminal and the files, so the PC's helper stops at once instead of
  when the path times out.
- `lib/`: the shared plumbing. `api.js`: requests to the hub (a lapsed sign-in reloads the page;
  no network, or an error page from Cloudflare rather than the hub's own words, is told in the
  page's language);
  `dom.js`: elements, the view on show, and a two-state button's `aria-pressed`;
  `sheet-action.js`: a button of a menu sheet that closes it and acts;
  `markup.js`: adds a feature's part of the page (each folder's `markup.js`: its view, dialogs
  and templates) when the feature's module is imported, so `index.html` keeps only the list and
  the files;
  `reveal.js`: shows the page once its texts are written in its font (below);
  `storage-keys.js`: the choices this browser keeps are all `meshless.<name>` (appearance,
  language, picture size, the touch hint seen, the number of PCs last listed); this moves the two kept under older names
  (`meshless:appearance`, i18next's `i18nextLng`) once, before anything reads them.
- `restore/`: "restore from a copy": puts back the PCs of a hub that lost its list, from a file of
  `tools/backup/`, after showing its date and names. Offered while the list is empty, or at
  `#restore` (`docs/recovery.md`).
- `manage/`: managing PCs. `add-pc.js`: the "add a PC" button: the hub's one-file installer is
  downloaded (`worker/README.md`) and a dialog shows the one Win+R line that runs it; once
  installed, the PC asks to join and the request shows on the list to approve (`join/`, whose
  approval asks for the name and shows the permanent id the hub would give it, `naming.js`).
  `actions.js`: each card's "more" button, a sheet with the PC's line and the MeshLess version it
  runs (when it said so): rename, remove (uninstalls MeshLess from the PC), keep
  a PC whose removal is still waiting, or take it off the list (always offered for a PC that is
  not connected, and the only way out for one that never connected). `ask.js`: the one dialog every
  question uses (a native `<dialog>`: Enter confirms, Esc cancels, a refusal shows in it; while
  the hub carries out an answer it cannot be cancelled, so its outcome is never lost);
  `ask-check.js`: what a name being typed would mean; it can be confirmed only while that is
  shown, and a check that failed can be tried again in the dialog.
  `state.js`: where a PC stands and its card's line: connected or not, never connected, being
  removed, uninstalled at the PC, or not connected since a time (today's as a time, an earlier
  day's with its date; date and time formatted by i18next in the page's language). `explain.js`: the hub's refusals
  in the page's words. `manage.css`: its look;
  dialogs open from the bottom on a phone.
- Sign out is a plain link to `/cdn-cgi/access/logout`, Cloudflare Access's own logout path on the
  site's address, which ends the Access session.
- `theme/`: the six palettes, light and dark, and the switcher in the list's header
  (`theme/README.md`). Every colour on the page, the new parts' included, comes from the palette.
- `style.css` (the shared sizes as tokens, buttons, icons, the live dot) and `dialog.css` (the one sheet
  every dialog uses), with each folder's own CSS: plain CSS, no build.
  Text is set in [Rubik](https://fonts.google.com/specimen/Rubik) (OFL), which has Hebrew, Arabic
  and Cyrillic, served with the page from `fonts/` (below, "Loading"); the icons are an SVG sprite
  in the page (`icons/markup.js`) (a `<use>` into another file is fetched again for every new element, so a card's icons were blank for a round
  trip), and `icon.svg` is the logo. The CSS works both right-to-left and left-to-right; the remote screen stays `ltr`.

## Loading

The PC list is the first thing shown, so nothing it does not need is loaded before it. Measured
live in Chrome until the list is complete: a first visit on Fast 4G went from 4.5 s to 2.2 s, a
later visit from 1.1 s to 0.4 s (1.6 s to 0.9 s on Fast 4G), with no layout shift.

- The screen's code, noVNC's fifty modules above all, is not imported by the list: `app.js`
  imports `screen/view.js` once the list is on show (and at the latest when a screen opens), so
  opening a screen finds it loaded. The terminal's (xterm.js) loads only when a terminal opens.
- Every file is kept by the browser for a year under the deploy's version (`/v/<version>/...`,
  `worker/src/site/files.ts`); a later visit asks only for `index.html` and the list. Addresses in
  the code stay relative (the texts' too, `i18n/setup.js`), so they keep that version.
- Rubik comes from `fonts/` (the files of `@fontsource-variable/rubik` 5.3.1, byte for byte the
  ones Google Fonts serves; `fonts/rubik.css` has Google's faces and ranges), not from Google:
  its style sheet held the first paint for a connection to two more servers. The Latin and the
  default language's Hebrew files are preloaded, so they load beside the code, not after the texts.
- `index.html` asks for `/api/devices` itself (`<link rel="preload">`), so the list comes back
  while the code loads; `list/devices.js` then takes that answer. It also connects to jsDelivr
  (i18next) at once.

## Languages (`i18n/`)

Hebrew, English, Arabic and Russian, with [i18next](https://www.i18next.com) (MIT, the most used
JavaScript i18n library, plural rules from the browser's `Intl.PluralRules`),
i18next-browser-languagedetector and i18next-http-backend, pinned in `i18n/i18next.js` and loaded
as ES modules from jsDelivr. The texts are `i18n/locales/<language>/<part>.json`, one part per
feature (`page`, `theme`, `control` for the screen's keys and touch, `manage`, `events`, `tools`, `files`); a key is looked
up in every part, so code names it the same wherever it lives. English is the fallback.
A sentence with two numbers puts together two texts, each with the plural forms of its own count
(the list's "3 computers, 2 connected now"; Hebrew has a form for two, Arabic six, Russian
one/few/many), so a number and a number word never meet in one phrase.

- The language is the one chosen in the picker (stored in `localStorage`, `meshless.language`), else the browser's,
  else English. Only the picker stores a choice. It does not come from the Google account:
  Google's ID token carries no `locale`, so Access has none to pass (`docs/findings.md`).
- Every text lives on its element as `data-i18n` (and `data-i18n-label` for an `aria-label`), so a
  change of language rewrites the page in place and sets `<html lang dir>` (`i18n/text.js`).
  No text of the page is written in code: only key names (Esc, Tab, Ctrl, F1) stay as they are.
  Each value put into a text is bidi-isolated (U+2068/U+2069), so in "מתחבר ל-PC-1..." the dots
  stay after the Latin name.
- No flash on opening: `<html data-loading>` keeps the page unseen (its colours show, `theme/boot.js`)
  until the texts are written and their fonts have loaded (`lib/reveal.js`), so it never shows empty
  labels, the other direction or a font swap. `index.html` loads `i18n/setup.js` as a module
  script of its own, so the texts start loading at once, not after the rest of the code.
- A new language: its name in `i18n/languages.js` and a `locales/<code>/` folder with every part
  and every key.

The page lives on its own address, behind Cloudflare Access: only people allowed in by Google
sign-in reach it, and the hub checks Access's signed token on every request from it
(`worker/src/access.ts`). The page holds no key of its own. On the hub's other address it is not
served at all.

`keyboard/`: the "all shortcuts to the PC" button. It enters full screen and calls
`navigator.keyboard.lock()` (the Keyboard Lock API, Chrome and Edge only; hidden elsewhere), so
Win, Alt+Tab, Ctrl+W, F5 and Esc go to the PC. The lock holds only in full screen; holding Esc for
two seconds leaves both. The note that all shortcuts go to the PC shows only once the page is in
full screen with the lock held; if the browser refuses either, a note says so. On a Windows
computer, Ctrl+Alt+Del and Win+L stay with it whatever a page does (the Ctrl+Alt+Del button sends
the first). `keyboard/hint.js`: the short note over the screen about the keyboard.

`win-key/`: the Windows key. Without that lock, Windows Chrome and Edge hand the page the key's
press but never its release, and open this computer's Start menu (`docs/findings.md`), so
`local-win.js` keeps that press from noVNC (sent, it would hold Win down on the PC), and any key
pressed while Win is down too (Win+. is this computer's emoji panel; sent, the PC got a plain
"."), and the note points to the ways that do work: the "all shortcuts" button, or the
Windows-key button that `menu.js` adds to the screen's bar (phones too). Its sheet sends Win alone
or Win+R, E, D, Tab, I, . as physical keys (`combos.js`), as MeshCentral's key menu and noVNC's
extra keys do.

`monitors/`: a PC with more than one monitor (`docs/protocol.md`, "The screen's monitors"). A
button in the screen's bar, shown only then, says what is on show (a monitor's number, or all)
and opens a sheet with a small map of the monitors as Windows places them, numbered in the PC's
order with the main one first and marked, and "All monitors"; picking one asks the PC for that
view. A PC with one monitor never shows it, so its screen is as it was. noVNC 1.7.0 reads the
PC's monitor messages but keeps only the first monitor's id, so `novnc-desktop.js` alone wraps
its handler to read the monitors too and writes the request (re-check it when the pinned noVNC
version changes); `wire.js` holds the bytes, `views.js` what the viewer knows (which view is on
show, the PC's monitors, a monitors change, a refused request) and `menu.js` the button and
sheet. When the monitors change the PC goes back to all of them, and a note over the screen
says so; a request the PC refuses leaves the view and says that.

The Ctrl+Alt+Del button is what opens the PIN box on a locked PC; plain keys and clicks on
the lock picture do nothing.

Keys from a computer keyboard reach the PC as physical keys (`pipe/README.md`), so the letters
follow the PC's own layout: to type Hebrew, switch the PC's layout (Alt+Shift), not this one.
Text that comes with no key of its own (an input method's, the emoji panel's, dictation) is typed
into an `EditContext` on the screen's canvas (`text/edit-context.js`, Chrome and Edge, not on touch
screens) and goes to the PC as characters, each its own keysym, whatever the PC's layout.

The site's own tests (`*.test.js`, for what runs without a browser) run in Node:
`node --test "site/**/*.test.js"`; `.assetsignore` keeps them out of the deployed page.

The whole page is tested in the installed Chrome with Playwright (`e2e/`, Windows only), against
a local hub and a real pipe on the same PC: `npm ci` in `worker/` and in `e2e/`, then `npm test`
in `e2e/`, which needs Go to build the pipe. `e2e/hub.ts` stands in for Cloudflare Access. The
screen's test runs only on CI, where the pipe is installed as a service (`e2e/pc.ts`).

To look at the layout without a hub, serve `site/` with any static server and answer
`GET /api/devices` with `[{"id": "a1", "name": "pc-1", "online": true, "state": null,
"connectedAt": "2026-01-01T00:00:00Z", "version": "0.8.4"}]`.
