// One dialog for every question the page asks: a name to type, or a yes or no. Enter confirms and
// Esc cancels (the browser's own <dialog>); a failed action keeps it open with the reason.
// Every text is a page text as [key, values], so it follows a change of language. A name asked
// for is a PC's unless the question says what it is (`label`, `maxLength`); a failure is a hub's
// refusal unless the question says how to read it (`explain`).
import "./markup.js"; // the sheets, before this looks for its own
import { clearText, setText } from "../i18n/text.js";
import { $ } from "../lib/dom.js";
import { explain } from "./explain.js";

const dialog = $("ask");
const show = (element, text) => (text ? setText(element, ...text) : clearText(element));

// While an action runs it cannot be cancelled: the hub carries it out anyway, and a question
// closed meanwhile lost its outcome (an added PC with no steps shown, the list not reloaded).
let busy = false;
function setBusy(on) {
  busy = on;
  $("ask-ok").disabled = on;
  $("ask-cancel").disabled = on;
}
$("ask-cancel").onclick = () => dialog.close();
dialog.addEventListener("cancel", (event) => busy && event.preventDefault());

// The question on show. The one dialog serves them in turn, so an earlier one never closes or
// changes the next (Chrome may still close a dialog on a second Esc).
let current = null;

function fill({ title, text, value, confirm, danger = false, label = ["manage.name"], maxLength = 64 }) {
  show($("ask-title"), title);
  show($("ask-text"), text);
  $("ask-field").hidden = value === undefined;
  show($("ask-label"), label);
  Object.assign($("ask-input"), { value: value ?? "", maxLength });
  show($("ask-ok"), confirm);
  $("ask-ok").classList.toggle("danger", danger);
  clearText($("ask-error"));
}

/** Resolves true once `action` has succeeded, false when cancelled.
 *  With a `value` the dialog asks for a name, starting from that value, all of it selected or the
 *  part `select` ([start, end]) names. */
export function ask(question) {
  const asked = (current = {});
  const mine = () => current === asked;
  const input = $("ask-input"), error = $("ask-error");
  fill(question);
  setBusy(false);
  return new Promise((resolve) => {
    let running = false;
    dialog.querySelector("form").onsubmit = async (event) => {
      event.preventDefault();
      const name = input.value.trim();
      if (!$("ask-field").hidden && !name) return show(error, ["manage.nameNeeded"]);
      running = true;
      setBusy(true);
      clearText(error);
      try {
        await question.action(name);
        resolve(true);
        if (mine()) dialog.close();
      } catch (failure) {
        if (mine() && dialog.open) show(error, (question.explain ?? explain)(failure));
        else resolve(false);
      } finally {
        running = false;
        if (mine()) setBusy(false);
      }
    };
    dialog.addEventListener("close", () => running || resolve(false), { once: true });
    dialog.showModal();
    if (!$("ask-field").hidden) input.setSelectionRange(...(question.select ?? [0, input.value.length]));
  });
}
