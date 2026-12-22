import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { bytes, duration } from "./format.js";

// i18next's `t` as far as units go: a page text with its values put in.
const textsOf = (language) => {
  const { units } = JSON.parse(readFileSync(new URL(`../i18n/locales/${language}/page.json`, import.meta.url)));
  return (key, values) => units[key.replace("units.", "")].replace(/{{(\w+)}}/g, (_, name) => values[name]);
};
const sizeIn = (language) => (value, options) => bytes(value, language, textsOf(language), options);

test("a size is in the largest unit that leaves at least 1", () => {
  const size = sizeIn("en");
  assert.equal(size(0), "0 B");
  assert.equal(size(1), "1 B");
  assert.equal(size(512), "512 B");
  assert.equal(size(16 * 1024 ** 3 - 100 * 1024 ** 2), "15.9 GB");
  assert.equal(size(2.5 * 1024 ** 4), "2.5 TB");
  assert.equal(size(5 * 1024 ** 5), "5,120 TB");
  assert.equal(size(1.5 * 1024 ** 2, { perSecond: true }), "1.5 MB/s");
});

test("each language writes every unit one way", () => {
  const sizes = [190, 1.5 * 1024, 15.9 * 1024 ** 2, 2 * 1024 ** 3];
  const written = (language) => sizes.map((value) => sizeIn(language)(value));
  assert.deepEqual(written("he"), ["190 B", "1.5 KB", "15.9 MB", "2 GB"]);
  assert.deepEqual(written("ru"), ["190 Б", "1,5 КБ", "15,9 МБ", "2 ГБ"]);
  assert.deepEqual(written("ar"), ["190 ب", "1.5 ك.ب", "15.9 م.ب", "2 غ.ب"]);
  assert.equal(sizeIn("he")(1.2 * 1024 ** 2, { perSecond: true }), "1.2 MB/s");
  assert.equal(sizeIn("ru")(1.2 * 1024 ** 2, { perSecond: true }), "1,2 МБ/с");
});

test("a time is in its two largest units", () => {
  assert.equal(duration(3 * 86400 + 4 * 3600 + 59, "en"), "3 days, 4 hours");
  assert.equal(duration(2 * 3600 + 5 * 60, "en"), "2 hours, 5 minutes");
  assert.equal(duration(42 * 60 + 7, "en"), "42 minutes, 7 seconds");
  assert.equal(duration(3 * 86400 + 59, "en"), "3 days");
  assert.equal(duration(125, "en", "short"), "2 min, 5 sec");
});

test("a time under a minute is in seconds, to a tenth", () => {
  assert.equal(duration(0, "en"), "0 seconds");
  assert.equal(duration(1, "en"), "1 second");
  assert.equal(duration(3.4, "en"), "3.4 seconds");
  assert.equal(duration(3.4, "he"), "3.4 שניות");
  assert.equal(duration(5, "en", "short"), "5 sec");
});
