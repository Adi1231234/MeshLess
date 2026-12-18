// The sheets that manage a PC: a name or a confirmation asked for (ask.js), a PC's menu
// (actions.js), and how to install a PC just added (add-pc.js).
import { addMarkup } from "../lib/markup.js";

addMarkup(`
<dialog id="ask" class="sheet" aria-labelledby="ask-title">
  <form>
    <h2 id="ask-title"></h2>
    <p id="ask-text"></p>
    <label id="ask-field"><span id="ask-label" data-i18n="manage.name"></span><input id="ask-input" maxlength="64" autocomplete="off" enterkeyhint="done"></label>
    <p id="ask-error" class="error" role="alert"></p>
    <div class="actions">
      <button id="ask-ok" class="btn primary"></button>
      <button id="ask-cancel" class="btn" type="button" data-i18n="common.cancel"></button>
    </div>
  </form>
</dialog>

<dialog id="pc-menu" class="sheet" aria-labelledby="pc-menu-title" closedby="any">
  <h2 id="pc-menu-title"></h2>
  <p id="pc-menu-state"></p>
  <p id="pc-menu-version" class="version" hidden></p>
  <div id="pc-menu-actions" class="stack"></div>
  <form method="dialog" class="stack"><button class="btn" data-i18n="common.close"></button></form>
</dialog>

<dialog id="added" class="sheet" aria-labelledby="added-title">
  <h2 id="added-title"></h2>
  <p data-i18n="manage.added.keep"></p>
  <ol>
    <li><span data-i18n="manage.added.run"></span>
      <code id="added-command" dir="ltr"></code>
      <button id="added-copy" class="btn" type="button"></button></li>
    <li id="added-allow"></li>
  </ol>
  <p data-i18n="manage.added.downloads"></p>
  <p id="added-offline" data-i18n="manage.added.offline"></p>
  <p id="added-secret" class="warn" data-i18n="manage.added.secret"></p>
  <p id="added-ask" class="warn" data-i18n="manage.added.approvalAsk" hidden></p>
  <form method="dialog" class="actions"><button class="btn primary" data-i18n="common.ok"></button></form>
</dialog>
`);
