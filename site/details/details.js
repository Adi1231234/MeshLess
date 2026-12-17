// A PC's details in a dialog: Windows, processor, memory, disks, network, uptime, who is signed
// in, and the MeshLess version. Asked of the PC (`info` on its control channel) as it opens, and
// again by Refresh (the processor's load changes).
import "./markup.js"; // the sheet, before this looks for it
import { i18next } from "../i18n/i18next.js";
import { languageReady } from "../i18n/setup.js";
import { setText } from "../i18n/text.js";
import { $ } from "../lib/dom.js";
import { openSheet } from "../tools/sheet.js";
import { bytes, duration } from "./format.js";
import { detailRows } from "./rows.js";

languageReady.then(() => {
  i18next.services.formatter.add("bytes", bytes);
  i18next.services.formatter.add("duration", duration);
});

// A page text, or the PC's own words, each line isolated so an address keeps its order in a
// right-to-left page.
function fill(element, shown) {
  if (shown.key) return setText(element, shown.key, shown.values), element;
  const lines = [shown].flat().map((line) => Object.assign(document.createElement("bdi"), { textContent: line }));
  element.replaceChildren(...lines.flatMap((line, i) => (i ? [document.createElement("br"), line] : [line])));
  return element;
}

const row = ([label, value]) => [fill(document.createElement("dt"), label), fill(document.createElement("dd"), value)];

async function ask(sheet, device) {
  const refresh = $("details-refresh");
  refresh.disabled = true;
  sheet.say("details.asking");
  try {
    const info = await sheet.call("info");
    if (!sheet.mine()) return;
    $("details-list").replaceChildren(...detailRows(info, device.version).flatMap(row));
    sheet.say(null);
  } catch (error) {
    sheet.fail(error);
  } finally {
    if (sheet.mine()) refresh.disabled = false;
  }
}

export function showDetails(device) {
  $("details-list").replaceChildren();
  const sheet = openSheet($("details"), device, "details.title");
  $("details-refresh").onclick = () => ask(sheet, device);
  ask(sheet, device);
}
