// The details' sizes and times in the page's language, as i18next formatters (details.js adds
// them): "{{total, bytes}}" and "{{uptime, duration}}" in a text.
const UNITS = ["byte", "kilobyte", "megabyte", "gigabyte", "terabyte"];

/** Bytes in the largest unit (of 1024, as Windows counts) that leaves at least 1: "15.9 GB". */
export function bytes(value, language) {
  const step = Math.min(UNITS.length - 1, Math.max(0, Math.floor(Math.log(value) / Math.log(1024))));
  const style = { style: "unit", unit: UNITS[step], maximumFractionDigits: 1 };
  return new Intl.NumberFormat(language, style).format(value / 1024 ** step);
}

/** Seconds in the two largest units: "3 days, 4 hours", "2 hours, 5 minutes", "42 seconds". */
export function duration(seconds, language) {
  const whole = Math.floor(seconds);
  const [days, hours, minutes] = [Math.floor(whole / 86400), Math.floor(whole / 3600) % 24, Math.floor(whole / 60) % 60];
  const all = { days, hours, minutes, seconds: whole % 60 };
  const first = Object.values(all).findIndex(Boolean); // a PC is up for a second at least
  const parts = Object.fromEntries(Object.entries(all).slice(first, first + 2));
  return new Intl.DurationFormat(language, { style: "long" }).format(parts);
}
