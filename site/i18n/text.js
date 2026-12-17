// Every text of the page is kept on its element as a key and values (data-i18n and
// data-i18n-values; data-i18n-label and data-i18n-label-values for an aria-label), so a change
// of language writes it again.
import { i18next } from "./i18next.js";

// An error whose message is one of the page's texts, so it is shown in the current language.
export class TextError extends Error {
  constructor(key, values = {}) {
    super(i18next.t(key, values));
    Object.assign(this, { key, values });
  }
}

// What an error says, as a value for setText: a text of the page, or the message as it came.
export const reasonOf = (error) => (error.key ? { key: error.key, values: error.values } : error.message);

// A value is a plain string or number, or a text of the page of its own: {key, values}.
function translate(key, values = {}) {
  const resolved = Object.entries(values).map(([name, value]) =>
    [name, value?.key ? translate(value.key, value.values) : value]);
  return i18next.t(key, Object.fromEntries(resolved));
}

// Where a text goes, and the two data attributes that keep its key and values.
const TEXT = { key: "i18n", values: "i18nValues", write: (element, text) => (element.textContent = text) };
const LABEL = {
  key: "i18nLabel", values: "i18nLabelValues", write: (element, text) => element.setAttribute("aria-label", text),
};

const render = (slot) => (element) =>
  slot.write(element, translate(element.dataset[slot.key], JSON.parse(element.dataset[slot.values] || "{}")));

function set(slot, element, key, values) {
  element.dataset[slot.key] = key;
  element.dataset[slot.values] = JSON.stringify(values);
  render(slot)(element);
}

export const setText = (element, key, values = {}) => set(TEXT, element, key, values);

export const setLabel = (element, key, values = {}) => set(LABEL, element, key, values);

// An element that shows no text for now, and keeps none to write again in another language.
export function clearText(element) {
  delete element.dataset.i18n;
  element.textContent = "";
}

// Writes every text in `root` (the whole page by default) in the current language.
export function renderTexts(root = document) {
  root.querySelectorAll("[data-i18n]").forEach(render(TEXT));
  root.querySelectorAll("[data-i18n-label]").forEach(render(LABEL));
}
