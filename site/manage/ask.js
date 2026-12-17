// One dialog for every question the page asks: a name to type, or a yes or no. Enter confirms and
// Esc cancels (the browser's own <dialog>); a failed action keeps it open with the reason.
// Every text is a page text as [key, values], so it follows a change of language.
import { clearText, setText } from "../i18n/text.js";
import { $ } from "../lib/dom.js";
import { explain } from "./explain.js";

$("ask-cancel").onclick = () => $("ask").close();

const show = (element, text) => (text ? setText(element, ...text) : clearText(element));

/** Resolves true once `action` has succeeded and the dialog has closed, false when cancelled.
 *  With a `value` the dialog asks for a name, starting from that value. */
export function ask({ title, text, value, confirm, danger = false, action }) {
  const dialog = $("ask"), field = $("ask-field"), input = $("ask-input"), ok = $("ask-ok"), error = $("ask-error");
  show($("ask-title"), title);
  show($("ask-text"), text);
  field.hidden = value === undefined;
  input.value = value ?? "";
  show(ok, confirm);
  ok.classList.toggle("danger", danger);
  clearText(error);
  let done = false;
  dialog.querySelector("form").onsubmit = async (event) => {
    event.preventDefault();
    const name = input.value.trim();
    if (!field.hidden && !name) return show(error, ["manage.nameNeeded"]);
    ok.disabled = true;
    clearText(error);
    try {
      await action(name);
      done = true;
      dialog.close();
    } catch (failure) {
      show(error, explain(failure));
    } finally {
      ok.disabled = false;
    }
  };
  dialog.showModal();
  if (!field.hidden) input.select();
  return new Promise((resolve) => dialog.addEventListener("close", () => resolve(done), { once: true }));
}
