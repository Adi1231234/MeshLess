// format.js's sizes and times as i18next formatters, for any page text: "{{total, bytes}}" and
// "{{uptime, duration}}". A module whose texts use them imports this file.
import { i18next } from "../i18n/i18next.js";
import { languageReady } from "../i18n/setup.js";
import { bytes, duration } from "./format.js";

languageReady.then(() => {
  const { formatter } = i18next.services;
  formatter.add("bytes", (value, language) => bytes(value, language, i18next.getFixedT(language)));
  // i18next also passes an object of the text's options, which is not duration's `style`.
  formatter.add("duration", (value, language) => duration(value, language));
});
