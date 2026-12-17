// The terminal's view: its bar, the terminal with its state over it, and its keys for a phone.
import { addMarkup } from "../lib/markup.js";

addMarkup(`
<section id="terminal" data-state="connecting">
  <nav class="bar">
    <div class="bar-title">
      <button id="term-back" class="btn compact" data-i18n-label="terminal.backLabel"><svg class="i mirror"><use href="#i-back"/></svg><span class="label" data-i18n="terminal.back"></span></button>
      <p class="who"><span class="dot"></span><strong id="term-title"></strong></p>
    </div>
    <div class="bar-buttons">
      <button id="term-copy" class="btn icon" data-i18n-label="terminal.copy"><svg class="i"><use href="#i-copy"/></svg></button>
      <button id="term-paste" class="btn icon" data-i18n-label="terminal.paste"><svg class="i"><use href="#i-paste"/></svg></button>
      <button id="term-more" class="btn icon" data-i18n-label="tools.more"><svg class="i"><use href="#i-more"/></svg></button>
    </div>
  </nav>
  <div class="stage">
    <div id="term-screen" dir="ltr"></div>
    <div class="overlay">
      <span class="spinner"></span>
      <p id="term-status" role="status"></p>
      <button id="term-again" class="btn primary"><svg class="i"><use href="#i-refresh"/></svg><span data-i18n="terminal.again"></span></button>
    </div>
  </div>
  <div id="term-keys" class="softkeys" dir="ltr" role="toolbar" data-i18n-label="terminal.keys"></div>
</section>
`);
