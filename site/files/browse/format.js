// Sizes and dates in the page's language, as the browser's Intl writes them ("1.5 MB", "١٫٥ ميغابايت");
// a size as the PC's details write one (details/format.js).
import { bytes } from "../../details/format.js";
import { i18next } from "../../i18n/i18next.js";

export const size = (value) => bytes(value, i18next.resolvedLanguage);

export const date = (ms) =>
  new Intl.DateTimeFormat(i18next.resolvedLanguage, { dateStyle: "short", timeStyle: "short" }).format(ms);
