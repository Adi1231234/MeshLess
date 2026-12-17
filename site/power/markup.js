// The sheet that restarts, shuts down or puts a PC to sleep (power.js).
import { addMarkup } from "../lib/markup.js";

addMarkup(`
<dialog id="power" class="sheet" aria-labelledby="power-title">
  <h2 id="power-title"></h2>
  <div id="power-choose" class="stack">
    <button class="btn" type="button" data-action="restart" data-i18n="power.restart"></button>
    <button class="btn" type="button" data-action="shutdown" data-i18n="power.shutdown"></button>
    <button class="btn" type="button" data-action="sleep" data-i18n="power.sleep"></button>
  </div>
  <div id="power-plan" hidden>
    <p id="power-text"></p>
    <p id="power-user"></p>
  </div>
  <p role="status"></p>
  <div class="actions">
    <button id="power-confirm" class="btn danger" type="button" hidden></button>
    <button id="power-cancel" class="btn" type="button" data-i18n="common.cancel"></button>
  </div>
</dialog>
`);
