// One row of the log: when (in the page's language and time zone), which PC (its name at the
// time, so a PC since renamed or taken off the list is still named), what happened and who did it.
import { setText } from "../i18n/text.js";
import { $ } from "../lib/dom.js";
import { whatHappened, whoDidIt } from "./what.js";

export function drawEntry(entry) {
  const item = $("log-entry").content.firstElementChild.cloneNode(true);
  const time = item.querySelector("time");
  item.dataset.id = entry.id;
  time.dateTime = entry.at;
  setText(time, "events.at", { at: Date.parse(entry.at) });
  item.querySelector(".pc").textContent = entry.name ?? entry.device;
  setText(item.querySelector(".what"), ...whatHappened(entry));
  const who = item.querySelector(".who");
  const text = whoDidIt(entry.actor);
  if (text) setText(who, ...text);
  else who.textContent = entry.actor; // the signed-in person's email
  return item;
}
