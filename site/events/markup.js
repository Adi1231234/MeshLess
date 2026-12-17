// The event log's view, and one entry of it (log.js).
import { addMarkup } from "../lib/markup.js";

addMarkup(`
<section id="log">
  <header class="top">
    <button id="log-back" class="btn compact" data-i18n-label="events.back"><svg class="i mirror"><use href="#i-back"/></svg><span class="label" data-i18n="events.back"></span></button>
  </header>
  <h1 data-i18n="events.button"></h1>
  <label class="log-filter"><span data-i18n="events.filter"></span><select id="log-pc"></select></label>
  <p id="log-status" role="status"></p>
  <ol id="log-entries" data-i18n-label="events.entries"></ol>
  <button id="log-older" class="btn" type="button" data-i18n="events.older" hidden></button>
  <p class="log-keep" data-i18n="events.keep"></p>
</section>

<template id="log-entry">
  <li><time></time><span class="pc"></span><span class="what"></span><span class="who"></span></li>
</template>
`);
