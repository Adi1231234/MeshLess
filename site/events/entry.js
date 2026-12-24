// One row of the log: when (in the page's language and time zone), which PC (its name at the
// time, so a PC since renamed or taken off the list is still named), what happened and who did it.
import "../details/formatters.js"; // sizes and times in the texts
import { setText } from "../i18n/text.js";
import { $ } from "../lib/dom.js";
import { wholeOf, whatHappened, whoDidIt } from "./what.js";

export function drawEntry(entry) {
  const item = $("log-entry").content.firstElementChild.cloneNode(true);
  const time = item.querySelector("time");
  item.dataset.id = entry.id;
  if (entry.type === "session") item.dataset.session = entry.session;
  time.dateTime = entry.at;
  setText(time, "events.at", { at: Date.parse(entry.at) });
  item.querySelector(".pc").textContent = entry.name ?? entry.device;
  const what = item.querySelector(".what");
  setText(what, ...whatHappened(entry));
  const whole = wholeOf(entry);
  if (whole) what.title = whole; // a tooltip, as a file's name cut short has (files/browse/row.js)
  const who = item.querySelector(".who");
  const text = whoDidIt(entry.actor);
  if (text) setText(who, ...text);
  else who.textContent = entry.actor; // the signed-in person's email
  return item;
}
