// Sizes, dates and speeds in the page's language, as the browser's Intl writes them ("1.5 MB",
// "١٫٥ ميغابايت"), a size as the PC's details write one (details/format.js). Each reads its own
// way wherever it goes (i18n/direction.js).
import { bytes, duration } from "../../details/format.js";
import { isolated } from "../../i18n/direction.js";
import { i18next } from "../../i18n/i18next.js";

const language = () => i18next.resolvedLanguage;

export const size = (value) => isolated(bytes(value, language()));

export const date = (ms) =>
  isolated(new Intl.DateTimeFormat(language(), { dateStyle: "short", timeStyle: "short" }).format(ms));

/** Bytes a second: "1.5 MB/s". */
export const speed = (value) => isolated(bytes(value, language(), { perSecond: true }));

/** Seconds left, short: "2 min, 5 sec". */
export const timeLeft = (seconds) => isolated(duration(Math.max(1, seconds), language(), "short"));
