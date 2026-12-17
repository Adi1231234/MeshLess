// A part of the page (a view, a sheet, the icons) is kept beside the code that uses it, as HTML in
// a module of its own, markup.js, which adds it to the page as it loads. The code imports it first,
// so the part is there before the code looks for any of its elements.
import { i18next } from "../i18n/i18next.js";
import { renderTexts } from "../i18n/text.js";

export function addMarkup(html) {
  const part = document.createElement("template");
  part.innerHTML = html;
  const added = [...part.content.children];
  document.body.append(part.content);
  // Before the language is ready, its first render (i18n/setup.js) writes these with the rest.
  if (i18next.isInitialized) for (const element of added) renderTexts(element);
}
