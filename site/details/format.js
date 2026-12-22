// Sizes and times in the page's language. A size's number is the browser's Intl (its digits and
// separators), its unit a page text ("units.megabyte"), so a language writes every unit one way:
// Intl's own short units mix a word and symbols ("190 בייט" beside "15.9 MB" in Hebrew, "1.5
// كيلوبايت" beside "15.9 م.ب" in Arabic). formatters.js gives both to the page's texts.
const UNITS = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte"];

/** Bytes in the largest unit (of 1024, as Windows counts) that leaves at least 1, its unit written
 *  by `t` (i18next's, in `language`): "15.9 GB", or "1.2 MB/s" `perSecond`. */
export function bytes(value, language, t, { perSecond = false } = {}) {
  const step = Math.min(UNITS.length - 1, Math.max(0, Math.floor(Math.log(value) / Math.log(1024))));
  const number = new Intl.NumberFormat(language, { maximumFractionDigits: 1 }).format(value / 1024 ** step);
  const size = t(`units.${UNITS[step]}`, { value: number });
  return perSecond ? t("units.perSecond", { size }) : size;
}

/** Seconds in the two largest units: "3 days, 4 hours", "2 hours, 5 minutes", "42 minutes, 7
 *  seconds"; under a minute to a tenth: "3.4 seconds". `style` "short" gives "2 min, 5 sec". */
export function duration(seconds, language, style = "long") {
  if (seconds < 60) {
    const unit = { style: "unit", unit: "second", unitDisplay: style, maximumFractionDigits: 1 };
    return new Intl.NumberFormat(language, unit).format(seconds);
  }
  const whole = Math.floor(seconds);
  const [days, hours, minutes] = [Math.floor(whole / 86400), Math.floor(whole / 3600) % 24, Math.floor(whole / 60) % 60];
  const all = { days, hours, minutes, seconds: whole % 60 };
  const first = Object.values(all).findIndex(Boolean);
  const parts = Object.fromEntries(Object.entries(all).slice(first, first + 2));
  return new Intl.DurationFormat(language, { style }).format(parts);
}
