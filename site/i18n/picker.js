// The language picker: each language in its own name. The choice is stored in this browser
// and wins over every detected language from then on.
import { i18next } from "./i18next.js";
import { languages } from "./languages.js";

function option([code, name]) {
  const item = new Option(name, code);
  item.lang = code;
  return item;
}

export function setupPicker(select) {
  select.replaceChildren(...Object.entries(languages).map(option));
  const showCurrent = () => (select.value = i18next.resolvedLanguage);
  showCurrent();
  i18next.on("languageChanged", showCurrent);
  select.onchange = () => {
    i18next.services.languageDetector.cacheUserLanguage(select.value, ["localStorage"]);
    i18next.changeLanguage(select.value);
  };
}
