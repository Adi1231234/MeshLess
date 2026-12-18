// The page's language: the one chosen in the picker, else the browser's, else English. Each
// change sets the page's language and direction and every text. index.html also loads this file as
// a module script of its own, so the texts start loading at once, not after the rest of the page's
// code; app.js waits for `languageReady` before writing any text.
import { HttpBackend, i18next, LanguageDetector } from "./i18next.js";
import { languages } from "./languages.js";
import { renderTexts } from "./text.js";

function applyLanguage() {
  const root = document.documentElement;
  root.lang = i18next.resolvedLanguage;
  root.dir = i18next.dir(i18next.resolvedLanguage);
  renderTexts();
}

async function setupLanguage() {
  i18next.on("languageChanged", applyLanguage);
  await i18next.use(LanguageDetector).use(HttpBackend).init({
    supportedLngs: Object.keys(languages),
    fallbackLng: "en",
    load: "languageOnly",
    // Texts are set as textContent, so a value needs no HTML escaping; it is isolated instead, so
    // a Latin name in a Hebrew or Arabic sentence keeps the punctuation around it in place.
    interpolation: { escape: (value) => `\u2068${value}\u2069` },
    // One file per language and part of the page; a key is looked up in every part, so it is
    // written as the same "manage.add.title" wherever its part lives.
    ns: ["page", "theme", "control", "manage", "events", "tools", "files", "join"],
    defaultNS: "page",
    fallbackNS: ["theme", "control", "manage", "events", "tools", "files", "join"],
    // Beside this file, so they come from the same deploy as the code (the hub's versioned paths).
    backend: { loadPath: `${new URL("locales/", import.meta.url)}{{lng}}/{{ns}}.json` },
    // Only a choice made in the picker is stored (picker.js), so the browser's language keeps
    // deciding until someone picks one.
    detection: { order: ["localStorage", "navigator"], caches: [], lookupLocalStorage: "meshless.language" },
  });
}

export const languageReady = setupLanguage();
