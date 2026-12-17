// Restarting, shutting down or sleeping a PC (`power` on its control channel), in two steps: the
// first call does nothing but answer the plan (error 1: what, who is signed in, in how many
// seconds), which the dialog shows, warning when someone is at the PC; only Confirm sends it again
// with "confirm": true.
import "./markup.js"; // the sheet, before this looks for it
import { setText } from "../i18n/text.js";
import { $ } from "../lib/dom.js";
import { CONFIRM_FIRST } from "../rpc/client.js";
import { openSheet } from "../tools/sheet.js";

const dialog = $("power");
const choices = () => $("power-choose").querySelectorAll("button");
let sheet = null; // the dialog's current opening (tools/sheet.js)

// One step of the dialog: choosing an action, or its plan to confirm.
function step(plan) {
  $("power-choose").hidden = Boolean(plan);
  $("power-plan").hidden = !plan;
  $("power-confirm").hidden = !plan;
  choices().forEach((button) => (button.disabled = false));
  $("power-confirm").disabled = false;
  setText($("power-cancel"), "common.cancel");
}

function showPlan(mine, plan) {
  if (!mine.mine()) return;
  const { name } = mine.device;
  step(plan);
  setText($("power-text"), `power.plan.${plan.action}`, { name, seconds: plan.seconds });
  const user = $("power-user");
  user.classList.toggle("warn", Boolean(plan.user));
  setText(user, plan.user ? "power.signedIn" : "power.nobody", { user: plan.user });
  setText($("power-confirm"), `power.confirm.${plan.action}`);
  $("power-confirm").onclick = () => confirm(mine, plan);
  mine.say(null);
  $("power-cancel").focus(); // Enter or a stray tap does nothing it cannot undo
}

async function ask(mine, action) {
  choices().forEach((button) => (button.disabled = true));
  mine.say("power.asking");
  try {
    await mine.call("power", { action }); // answered with the plan as error 1: nothing is done
  } catch (error) {
    if (error.code === CONFIRM_FIRST) return showPlan(mine, error.data);
    mine.fail(error);
  }
  if (mine.mine()) step(null);
}

async function confirm(mine, plan) {
  $("power-confirm").disabled = true;
  try {
    const done = await mine.call("power", { action: plan.action, confirm: true });
    if (!mine.mine()) return;
    $("power-confirm").hidden = true;
    setText($("power-cancel"), "common.close");
    mine.say(`power.done.${done.action}`, { seconds: done.seconds });
  } catch (error) {
    mine.fail(error);
  } finally {
    if (mine.mine()) $("power-confirm").disabled = false;
  }
}

choices().forEach((button) => (button.onclick = () => ask(sheet, button.dataset.action)));
$("power-cancel").onclick = () => dialog.close();

export function showPower(device) {
  step(null);
  sheet = openSheet(dialog, device, "power.title");
}
