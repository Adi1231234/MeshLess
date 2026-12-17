// The terminal view's code, xterm.js with it: app.js imports this only when a terminal first
// opens. Importing it wires the view's controls, once.
import "./markup.js"; // the view, which app.js has added already
import { $ } from "../lib/dom.js";
import { followVisibleArea } from "../typing/visible-area.js";
import { setupTermClipboard } from "./clipboard.js";
import { renderTermKeys } from "./keys.js";
import { sendKeys, startAgain } from "./session.js";

export { endTerminal, showTerminal } from "./session.js";

$("term-again").onclick = startAgain;
setupTermClipboard($("term-copy"), $("term-paste"));
renderTermKeys($("term-keys"), sendKeys);
followVisibleArea(); // the view keeps above a phone's keyboard, as the screen does
