// A PC's details in a dialog: Windows, processor, memory, disks, network, uptime, who is signed
// in, and the MeshLess version. Asked of the PC (`info` on its control channel) as it opens, and
// again by Refresh (the processor's load changes).
import "./markup.js"; // the sheet, before this looks for it
import { i18next } from "../i18n/i18next.js";
import { languageReady } from "../i18n/setup.js";
import { detailRow } from "../i18n/shown.js";
import { $ } from "../lib/dom.js";
import { openSheet } from "../tools/sheet.js";
import { bytes, duration } from "./format.js";
import { detailRows } from "./rows.js";

languageReady.then(() => {
  i18next.services.formatter.add("bytes", (value, language) => bytes(value, language, i18next.getFixedT(language)));
  i18next.services.formatter.add("duration", duration);
});

async function ask(sheet, device) {
  const refresh = $("details-refresh");
  refresh.disabled = true;
  sheet.say("details.asking");
  try {
    const info = await sheet.call("info");
    if (!sheet.mine()) return;
    $("details-list").replaceChildren(...detailRows(info, device.version).flatMap(detailRow));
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
