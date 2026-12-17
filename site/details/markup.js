// The sheet with a PC's details (details.js).
import { addMarkup } from "../lib/markup.js";

addMarkup(`
<dialog id="details" class="sheet wide" aria-labelledby="details-title" closedby="any">
  <h2 id="details-title"></h2>
  <p role="status"></p>
  <dl id="details-list"></dl>
  <form method="dialog" class="actions">
    <button id="details-refresh" class="btn" type="button"><svg class="i"><use href="#i-refresh"/></svg><span data-i18n="details.refresh"></span></button>
    <button class="btn primary" data-i18n="common.close"></button>
  </form>
</dialog>
`);
