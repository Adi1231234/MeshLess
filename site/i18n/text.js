// Every text of the page is kept on its element as a key and values (data-i18n and
// data-i18n-values; data-i18n-label for an aria-label), so a change of language writes it again.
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

function render(element) {
  element.textContent = translate(element.dataset.i18n, JSON.parse(element.dataset.i18nValues || "{}"));
}

export function setText(element, key, values = {}) {
  element.dataset.i18n = key;
  element.dataset.i18nValues = JSON.stringify(values);
  render(element);
}

export function renderTexts() {
  document.querySelectorAll("[data-i18n]").forEach(render);
  document.querySelectorAll("[data-i18n-label]").forEach((element) =>
    element.setAttribute("aria-label", i18next.t(element.dataset.i18nLabel)));
}
