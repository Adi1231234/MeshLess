// The files view, as a computer's file manager lays one out: a bar with the actions (those for
// what is selected once something is), where the folder is, the folder's entries in a pane of
// their own that scrolls under a header that stays, and a line of totals. On a phone the actions
// are a bar at the bottom, within the thumb's reach. The transfers and the menu have their own.
import { addMarkup } from "../lib/markup.js";
import "./menu/markup.js";
import { transfersMarkup } from "./transfer/markup.js";

const icon = (name, extra = "") => `<svg class="i ${extra}"><use href="#i-${name}"/></svg>`;
const action = (id, name, label, kind = "") =>
  `<button id="${id}" class="btn compact ${kind}" type="button" data-ready data-i18n-label="${label}">${icon(name)}<span class="label" data-i18n="${label}"></span></button>`;
const sort = (by, label) =>
  `<th scope="col" data-sort="${by}"><button type="button"><span data-i18n="${label}"></span>${icon("up")}</button></th>`;

addMarkup(`
<section id="files" data-state="connecting">
  <header class="files-top">
    <button id="files-back" class="btn icon" type="button" data-i18n-label="files.back">${icon("back", "mirror")}</button>
    <h1 id="files-title" dir="auto"></h1>
    <div class="files-actions" role="toolbar" data-i18n-label="files.actions">
      <div class="files-default files-group">
        ${action("files-upload", "upload", "files.upload", "primary")}
        ${action("files-upload-folder", "folder-up", "files.uploadFolder")}
        ${action("files-mkdir", "folder-plus", "files.newFolder")}
      </div>
      <div class="files-chosen">
        <button id="files-none" class="btn icon" type="button" data-i18n-label="files.select.none">${icon("close")}</button>
        <span id="files-count" role="status"></span>
        <span id="files-on-chosen" class="files-group"></span>
      </div>
    </div>
  </header>
  <nav class="files-where" data-i18n-label="files.where">
    <button id="files-up" class="btn icon" type="button" data-ready data-i18n-label="files.up">${icon("arrow-up")}</button>
    <ol id="files-crumbs"></ol>
    <button id="files-refresh" class="btn icon" type="button" data-ready data-i18n-label="files.refresh">${icon("refresh")}</button>
  </nav>
  <div id="files-pane">
    <table id="files-table" role="grid" aria-multiselectable="true" aria-labelledby="files-title">
      <thead><tr>
        <th scope="col" class="check"><input id="files-all" type="checkbox" data-i18n-label="files.select.all"></th>
        ${sort("name", "files.column.name")}${sort("size", "files.column.size")}${sort("date", "files.column.modified")}
        <th scope="col" class="more"><span class="unseen" data-i18n="files.column.actions"></span></th>
      </tr></thead>
      <tbody id="files-entries"></tbody>
    </table>
    <div class="files-ghosts" aria-hidden="true">${'<span class="ghost"></span>'.repeat(8)}</div>
    <div id="files-note">
      <svg class="i"><use id="files-note-icon" href="#i-folder"/></svg>
      <p id="files-status" role="status"></p>
      <p id="files-hint"></p>
      <button id="files-note-action" class="btn primary" type="button">${icon("refresh")}<span></span></button>
    </div>
  </div>
  <div class="files-drop" aria-hidden="true">${icon("upload")}<p id="files-drop-text"></p></div>
  <footer class="files-foot"><span id="files-summary"></span><span id="files-free"></span>${transfersMarkup}</footer>
  <input id="files-pick" type="file" multiple hidden>
  <input id="files-pick-folder" type="file" webkitdirectory hidden>
</section>

<template id="files-row">
  <tr tabindex="-1" aria-selected="false">
    <td class="check"><input type="checkbox" tabindex="-1"></td>
    <td class="entry">${icon("file", "kind")}<span dir="auto"></span></td>
    <td class="size"><span></span></td>
    <td class="date"><span></span></td>
    <td class="more"><button class="btn icon" type="button" tabindex="-1" aria-haspopup="menu">${icon("more")}</button></td>
  </tr>
</template>
`);
