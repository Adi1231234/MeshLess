// The sheet that sends a message to a PC's screen (message.js).
import { addMarkup } from "../lib/markup.js";

addMarkup(`
<dialog id="message" class="sheet" aria-labelledby="message-title">
  <form>
    <h2 id="message-title"></h2>
    <label><span data-i18n="message.text"></span><textarea id="message-text" rows="3" maxlength="4000" required></textarea></label>
    <label><span data-i18n="message.seconds"></span><input id="message-seconds" type="number" inputmode="numeric" min="0" max="86400" value="0"></label>
    <label class="check"><input id="message-wait" type="checkbox"><span data-i18n="message.wait"></span></label>
    <p role="status"></p>
    <div class="actions">
      <button id="message-send" class="btn primary" data-i18n="message.send"></button>
      <button id="message-close" class="btn" type="button" data-i18n="common.close"></button>
    </div>
  </form>
</dialog>
`);
