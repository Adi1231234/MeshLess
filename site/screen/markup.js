// The screen's view: its bar, the picture with its state over it, and the keys under it for a phone.
import { addMarkup } from "../lib/markup.js";

addMarkup(`
<section id="viewer" data-state="connecting">
  <nav class="bar">
    <div class="bar-title">
      <button id="disconnect" class="btn compact" data-i18n-label="screen.disconnectLabel"><svg class="i mirror"><use href="#i-back"/></svg><span class="label" data-i18n="screen.disconnect"></span></button>
      <p class="who"><span class="dot"></span><strong id="title"></strong></p>
    </div>
    <div class="bar-buttons">
      <button id="keyboard" class="btn icon toggle touch-only" data-live disabled data-i18n-label="typing.keyboard" aria-pressed="false"><svg class="i"><use href="#i-keys"/></svg></button>
      <button id="zoom" class="btn icon touch-only" data-live disabled data-i18n-label="touch.realSize" aria-pressed="false"><svg class="i enter"><use href="#i-zoom-in"/></svg><svg class="i leave"><use href="#i-zoom-out"/></svg></button>
      <button id="cad" class="btn" data-live disabled><svg class="i"><use href="#i-keys"/></svg>Ctrl+Alt+Del</button>
      <button id="keys" class="btn icon toggle" data-i18n-label="keys.capture" aria-pressed="false" hidden><svg class="i"><use href="#i-command"/></svg></button>
      <button id="fullscreen" class="btn icon" data-i18n-label="screen.fullscreen" aria-pressed="false"><svg class="i enter"><use href="#i-expand"/></svg><svg class="i leave"><use href="#i-shrink"/></svg></button>
      <button id="screen-more" class="btn icon" data-i18n-label="tools.more"><svg class="i"><use href="#i-more"/></svg></button>
      <button id="fold-bar" class="btn icon touch-only" data-i18n-label="touch.foldBar"><svg class="i"><use href="#i-up"/></svg></button>
    </div>
  </nav>
  <div class="stage">
    <div id="screen" dir="ltr"></div>
    <p id="keys-hint" class="keys-hint" role="status" data-i18n="keys.hint" hidden></p>
    <div class="overlay">
      <span class="spinner"></span>
      <p id="status" role="status"></p>
      <button id="retry" class="btn primary"><svg class="i"><use href="#i-refresh"/></svg><span data-i18n="screen.retry"></span></button>
    </div>
    <button id="unfold-bar" class="btn" data-i18n-label="touch.unfoldBar"><svg class="i"><use href="#i-down"/></svg></button>
  </div>
  <div id="softkeys" class="softkeys" dir="ltr" role="toolbar" data-i18n-label="typing.softkeys" hidden>
    <button id="phone-keyboard" class="btn key toggle" type="button" data-i18n-label="typing.phoneKeyboard" aria-pressed="false"><svg class="i"><use href="#i-keys"/></svg></button>
    <button id="paste" class="btn key" type="button" data-i18n="clipboard.paste"></button>
  </div>
  <textarea id="typing" aria-hidden="true" tabindex="-1" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false"></textarea>
</section>
`);
