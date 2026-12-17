// A tool's dialog for one PC (details, message, power): its title names the PC, its status line
// says what is happening, and it holds the PC's control channel while it is open.
import { clearText, reasonOf, setText } from "../i18n/text.js";
import { controlWhileOpen } from "../rpc/control.js";

// The opening of each dialog on show. The one dialog serves each PC in turn, so a call that
// answers after it was closed (or opened again) changes nothing.
const opened = new WeakMap();

/** Opens `dialog` for `device`: {device, call(method, params), mine(), say(key, values), fail(error)}. */
export function openSheet(dialog, device, titleKey) {
  const opening = {};
  opened.set(dialog, opening);
  const mine = () => opened.get(dialog) === opening && dialog.open;
  const status = dialog.querySelector("[role=status]");
  setText(dialog.querySelector("h2"), titleKey, { name: device.name });
  clearText(status);
  dialog.showModal();
  const control = controlWhileOpen(dialog, device.id);
  control.catch(() => {}); // a failure is shown when a call needs the channel
  return {
    device,
    mine,
    call: async (method, params) => (await control).call(method, params),
    say: (key, values = {}) => mine() && (key ? setText(status, key, { name: device.name, ...values }) : clearText(status)),
    fail: (error) => mine() && setText(status, "tools.failed", { reason: reasonOf(error) }),
  };
}
