// "Restore from a copy": puts back the PCs of a hub that lost its list (docs/recovery.md), from a
// file tools/backup saved. Offered only while the list is empty, or at the address "#restore" for
// a hub that lost some of them: it is not for every day.
import { setText } from "../i18n/text.js";
import { send } from "../lib/api.js";
import { $ } from "../lib/dom.js";
import { routedRestore } from "../lib/route.js";
import { DEVICES_PUSHED } from "../list/live.js";
import { ask } from "../manage/ask.js";
import { explain } from "../manage/explain.js";
import { namesOf, readCopy } from "./copy.js";

const NOT_A_COPY = ["manage.restore.notACopy"];

const say = (...text) => setText($("restore-note"), ...text);

/** Shows what `file` would put back, and does it once confirmed. The hub pushes the new list. */
async function restore(file) {
  const copy = readCopy(await file.text());
  if (!copy) return say(...NOT_A_COPY);
  const { takenAt, devices } = copy;
  await ask({
    title: ["manage.restore.title"],
    text: ["manage.restore.text", { names: namesOf(devices), at: takenAt }],
    confirm: ["manage.restore.confirm"],
    explain: (error) => (error.status === 400 ? NOT_A_COPY : explain(error)),
    action: async () => {
      const { restored, conflicts } = await (await send("/api/devices/restore", "POST", { devices })).json();
      if (conflicts.length) say("manage.restore.conflicts", { names: namesOf(devices, conflicts) });
      else say(restored.length ? "manage.restore.done" : "manage.restore.nothing");
    },
  });
}

export function setupRestore() {
  const file = $("restore-file");
  let empty = false;
  const offer = () => ($("restore").hidden = !empty && !routedRestore());
  $("restore").onclick = () => file.click();
  file.onchange = () => {
    const [chosen] = file.files;
    file.value = ""; // the same file chosen again is a change too
    if (chosen) restore(chosen);
  };
  addEventListener("hashchange", offer);
  addEventListener(DEVICES_PUSHED, ({ detail }) => {
    empty = !detail.devices.length;
    offer();
  });
  offer();
}
