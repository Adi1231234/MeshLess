// Every text of the page is kept on its element as a key and values (data-i18n and
// data-i18n-values; data-i18n-label and data-i18n-label-values for an aria-label), so a change
// of language writes it again.
import { i18next } from "./i18next.js";

// An error whose message is one of the page's texts, so it is shown in the current language.
export class TextError extends Error {
  constructor(key) {
    super(i18next.t(key));
    this.key = key;
  }
}

// What an error says, as a value for setText: a text of the page, or the message as it came.
export const reasonOf = (error) => (error.key ? { key: error.key } : error.message);

// A value is a plain string or number, or a text of the page of its own: {key, values}.
function translate(key, values = {}) {
  const resolved = Object.entries(values).map(([name, value]) =>
    [name, value?.key ? translate(value.key, value.values) : value]);
  return i18next.t(key, Object.fromEntries(resolved));
}

const valuesOf = (json) => JSON.parse(json || "{}");

function render(element) {
  element.textContent = translate(element.dataset.i18n, valuesOf(element.dataset.i18nValues));
}

function renderLabel(element) {
  element.setAttribute("aria-label", translate(element.dataset.i18nLabel, valuesOf(element.dataset.i18nLabelValues)));
}

export function setText(element, key, values = {}) {
  element.dataset.i18n = key;
  element.dataset.i18nValues = JSON.stringify(values);
  render(element);
}

export function setLabel(element, key, values = {}) {
  element.dataset.i18nLabel = key;
  element.dataset.i18nLabelValues = JSON.stringify(values);
  renderLabel(element);
}

// An element that shows no text for now, and keeps none to write again in another language.
export function clearText(element) {
  delete element.dataset.i18n;
  element.textContent = "";
}

// Writes every text in `root` (the whole page by default) in the current language.
export function renderTexts(root = document) {
  root.querySelectorAll("[data-i18n]").forEach(render);
  root.querySelectorAll("[data-i18n-label]").forEach(renderLabel);
}
