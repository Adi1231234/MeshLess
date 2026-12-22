// CI runs it: node --test "site/**/*.test.js".
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { whatReported } from "./reported.js";

const reported = (event, detail) => whatReported({ type: `device.${event}`, detail });
const path = "/C:/Users/pc-1/a.pdf";
const shown = `\u2066${path}\u2069`; // reads left to right

const KNOWN = [
  ["command-run", { exit: 0, seconds: 3.4 }, "commandDone", { exit: 0, seconds: 3.4 }],
  ["command-run", { exit: 5, seconds: 75 }, "commandFailed", { exit: 5, seconds: 75 }],
  ["command-run", { exit: 0, seconds: 1, as_user: true }, "commandDoneAsUser", { exit: 0, seconds: 1 }],
  ["command-run", { exit: -1, seconds: 1, as_user: true }, "commandFailedAsUser", { exit: -1, seconds: 1 }],
  ["shell-opened", undefined, "shellOpened"],
  ["screen-opened", null, "screenOpened"],
  ["file-received", { path, size: 9 }, "fileReceived", { path: shown, size: 9 }],
  ["file-received", { path, size: 9, cut: true }, "fileReceivedCut", { path: shown, size: 9 }],
  ["file-sent", { path, size: 9 }, "fileSent", { path: shown, size: 9 }],
  ["file-sent", { path, size: 9, cut: true }, "fileSentCut", { path: shown, size: 9 }],
  ["files-more", { files: 3, size: 30 }, "filesMore", { count: 3, size: 30 }],
  ["power", { action: "restart" }, "restart"],
  ["power", { action: "shutdown" }, "shutdown"],
  ["power", { action: "sleep" }, "sleep"],
];

test("each event the pipe reports has its own words, with the fields worth reading", () => {
  for (const [event, detail, key, ...values] of KNOWN) {
    assert.deepEqual(reported(event, detail), [`events.reported.${key}`, ...values]);
  }
});

test("an event or a power action this page does not know is named as it came", () => {
  assert.deepEqual(reported("something-new", { a: 1 }), ["events.what.reported", { event: "something-new" }]);
  assert.deepEqual(reported("constructor"), ["events.what.reported", { event: "constructor" }]);
  assert.deepEqual(reported("power", { action: "hibernate" }), ["events.what.reported", { event: "power" }]);
});

test("every language has every text, in each of its plural forms, and names only values it is given", () => {
  for (const language of ["en", "he", "ar", "ru"]) {
    const file = new URL(`../i18n/locales/${language}/events.json`, import.meta.url);
    const texts = JSON.parse(readFileSync(file)).events.reported;
    const { pluralCategories } = new Intl.PluralRules(language).resolvedOptions();
    const forms = pluralCategories.filter((form) => form !== "zero"); // never reported for no files
    for (const [, , key, values = {}] of KNOWN) {
      for (const name of "count" in values ? forms.map((form) => `${key}_${form}`) : [key]) {
        assert.ok(texts[name], `${language}: ${name}`);
        for (const [, value] of texts[name].matchAll(/{{(\w+)/g)) assert.ok(value in values, `${language}: ${name}`);
      }
    }
  }
});
