// One dialog for every question the page asks: a name to type, or a yes or no. Enter confirms and
// Esc cancels (the browser's own <dialog>); a failed action keeps it open with the reason.
import { $ } from "../dom.js";
import { explain } from "./explain.js";

$("ask-cancel").onclick = () => $("ask").close();

/** Resolves true once `action` has succeeded and the dialog has closed, false when cancelled.
 *  With a `value` the dialog asks for a name, starting from that value. */
export function ask({ title, text = "", value, confirm, danger = false, action }) {
  const dialog = $("ask"), field = $("ask-field"), input = $("ask-input"), ok = $("ask-ok"), error = $("ask-error");
  $("ask-title").textContent = title;
  $("ask-text").textContent = text;
  field.hidden = value === undefined;
  input.value = value ?? "";
  ok.textContent = confirm;
  ok.classList.toggle("danger", danger);
  error.textContent = "";
  let done = false;
  dialog.querySelector("form").onsubmit = async (event) => {
    event.preventDefault();
    const name = input.value.trim();
    if (!field.hidden && !name) return (error.textContent = "צריך לכתוב שם");
    ok.disabled = true;
    error.textContent = "";
    try {
      await action(name);
      done = true;
      dialog.close();
    } catch (failure) {
      error.textContent = explain(failure);
    } finally {
      ok.disabled = false;
    }
  };
  dialog.showModal();
  if (!field.hidden) input.select();
  return new Promise((resolve) => dialog.addEventListener("close", () => resolve(done), { once: true }));
}
