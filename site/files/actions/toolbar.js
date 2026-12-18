// The bar of actions and the line of totals follow the selection: with nothing selected the bar
// has what goes into the folder, with some it says how many and has what can be done to them
// (actions.js). The totals say how many entries the folder holds, or how many are selected and
// their files' size, and how much room is left on the drive.
import { clearText, setLabel, setText } from "../../i18n/text.js";
import { $ } from "../../lib/dom.js";
import { size } from "../browse/format.js";
import { driveOf } from "../browse/path.js";
import { stateNow } from "../state.js";
import { entryItems } from "./actions.js";

function button({ label: [key, values], icon, danger, run }) {
  const made = document.createElement("button");
  Object.assign(made, { type: "button", className: `btn compact${danger ? " danger" : ""}`, onclick: run });
  made.innerHTML = `<svg class="i"><use href="#i-${icon}"/></svg><span class="label"></span>`;
  setText(made.lastChild, key, values);
  setLabel(made, key, values);
  return made;
}

function showTotals(here, chosen) {
  const summary = $("files-summary");
  const files = chosen.filter((entry) => !entry.dir); // a folder's size is not known, as in Explorer
  const bytes = files.reduce((sum, entry) => sum + entry.size, 0);
  if (files.length) setText(summary, "files.chosenSize", { count: chosen.length, size: size(bytes) });
  else if (chosen.length) setText(summary, "files.chosen", { count: chosen.length });
  else setText(summary, "files.summary", { count: here.entries.length });
  const drive = driveOf(here.folder);
  const disk = here.disks?.find((one) => one.path === drive);
  if (disk?.free === undefined) clearText($("files-free"));
  else setText($("files-free"), "files.free", { free: size(disk.free), drive });
}

/** Shows the bar and the totals for `chosen`, the selected entries of the session `here`. */
export function showChosen(here, chosen) {
  const view = $("files");
  const had = view.hasAttribute("data-chosen");
  const moved = $("files-on-chosen").contains(document.activeElement) || $("files-none") === document.activeElement;
  view.toggleAttribute("data-chosen", chosen.length > 0);
  setText($("files-count"), "files.chosen", { count: chosen.length });
  $("files-on-chosen").replaceChildren(...(chosen.length ? entryItems(here, chosen).map(button) : []));
  if (["ready", "empty"].includes(stateNow())) showTotals(here, chosen);
  else [$("files-summary"), $("files-free")].forEach(clearText);
  if (moved && had && !chosen.length) $("files-upload").focus(); // its button went with the selection
}
