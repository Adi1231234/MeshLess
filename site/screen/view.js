// The screen view's code, noVNC with it (about fifty modules): app.js imports this only when a
// screen first opens, or once the list is on show, so the list never waits for it. Importing it
// wires the view's controls, once.
import "./markup.js"; // the view, which app.js has added already
import { setupClipboard } from "../clipboard/setup.js";
import { setupKeyCapture } from "../keyboard/capture.js";
import { $ } from "../lib/dom.js";
import { setupMonitors } from "../monitors/menu.js";
import { sendTypedText } from "../text/edit-context.js";
import { setupTouch } from "../touch/setup.js";
import { setupTyping } from "../typing/setup.js";
import { keepLocalWinKey } from "../win-key/local-win.js";
import { setupWinKey } from "../win-key/menu.js";
import { setupFullscreen } from "./fullscreen.js";
import { keepFocusOnScreen } from "./keep-focus.js";
import { ctrlAltDel, currentRfb, focusScreen, retryScreen } from "./screen.js";

export { endScreen, showScreen } from "./screen.js";

$("cad").onclick = ctrlAltDel;
$("retry").onclick = retryScreen;
setupFullscreen();
setupKeyCapture();
setupWinKey(currentRfb);
setupMonitors();
keepFocusOnScreen(focusScreen, [$("win-menu"), $("monitor-menu")]);
keepLocalWinKey();
setupTouch(currentRfb);
setupTyping(currentRfb);
setupClipboard(currentRfb);
sendTypedText(currentRfb);
