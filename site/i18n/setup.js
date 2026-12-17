// The page's language: the one chosen in the picker, else the Google account's, else the
// browser's, else English. Each change sets the page's language and direction and every text.
import { googleAccountDetector } from "./google.js";
import { HttpBackend, i18next, LanguageDetector } from "./i18next.js";
import { languages } from "./languages.js";
import { renderTexts } from "./text.js";

function applyLanguage() {
  const root = document.documentElement;
  root.lang = i18next.resolvedLanguage;
  root.dir = i18next.dir(i18next.resolvedLanguage);
  renderTexts();
}

export async function setupLanguage() {
  const detector = new LanguageDetector().addDetector(await googleAccountDetector());
  i18next.on("languageChanged", applyLanguage);
  await i18next.use(detector).use(HttpBackend).init({
    supportedLngs: Object.keys(languages),
    fallbackLng: "en",
    load: "languageOnly",
    // Texts are set as textContent, so a value needs no HTML escaping; it is isolated instead, so
    // a Latin name in a Hebrew or Arabic sentence keeps the punctuation around it in place.
    interpolation: { escape: (value) => `\u2068${value}\u2069` },
    backend: { loadPath: "i18n/locales/{{lng}}.json" },
    // Only a choice made in the picker is stored (picker.js), so a detected language never
    // hides the Google account's language when Access starts to pass it.
    detection: { order: ["localStorage", "googleAccount", "navigator"], caches: [] },
  });
}
