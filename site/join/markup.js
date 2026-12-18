// A card for each PC asking to join (requests.js): who and what it is, a warning when another
// request shares its name or IP, and Approve and Reject (answer.js).
import { addMarkup } from "../lib/markup.js";

addMarkup(`
<template id="join-card">
  <li class="join">
    <div class="join-head">
      <span class="join-tile"><svg class="i"><use href="#i-monitor"/></svg></span>
      <div class="join-who">
        <p class="join-asking" data-i18n="join.asking"></p>
        <p class="join-computer"></p>
        <p class="join-state"><span class="dot"></span><span class="label"></span></p>
      </div>
    </div>
    <dl class="join-details"></dl>
    <p class="join-warn" role="alert" hidden><svg class="i"><use href="#i-alert"/></svg><span class="label"></span></p>
    <p class="join-error" role="alert"></p>
    <div class="join-actions">
      <button class="btn primary approve" type="button"><svg class="i"><use href="#i-check"/></svg><span data-i18n="join.approve"></span></button>
      <button class="btn reject" type="button"><svg class="i"><use href="#i-close"/></svg><span data-i18n="join.reject"></span></button>
    </div>
  </li>
</template>
`);
