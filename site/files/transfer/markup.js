// The transfers panel: a header with how many are left, a button that folds it and one that clears
// those that are over, then one row per file or folder on its way. The view puts it in its line of
// totals, which it stands on (files/markup.js).
export const transfersMarkup = `
<aside id="files-transfers" hidden aria-labelledby="files-transfers-title">
  <header>
    <h2 id="files-transfers-title" data-i18n="files.transfer.list"></h2>
    <span id="files-transfers-left"></span>
    <button id="files-transfers-clear" class="btn compact" type="button" data-i18n="files.transfer.clear"></button>
    <button id="files-transfers-fold" class="btn icon" type="button" aria-expanded="true" aria-controls="files-transfers-list" data-i18n-label="files.transfer.fold"><svg class="i"><use href="#i-down"/></svg></button>
  </header>
  <ol id="files-transfers-list"></ol>
</aside>

<template id="files-transfer">
  <li data-state="waiting">
    <svg class="i"><use/></svg>
    <span class="what" dir="auto"></span>
    <button class="btn icon" type="button"><svg class="i"><use href="#i-close"/></svg></button>
    <span class="meter"><span></span></span>
    <span class="amount"></span>
  </li>
</template>`;
