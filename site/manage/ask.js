// One dialog for every question the page asks: a name to type, or a yes or no. Enter confirms and
// Esc cancels (the browser's own <dialog>); a failed action keeps it open with the reason.
// Every text is a page text as [key, values], so it follows a change of language. A name asked
// for is a PC's unless the question says what it is (`label`, `maxLength`); a failure is a hub's
// refusal unless the question says how to read it (`explain`). A question with a `check` shows what
// the name typed would mean, and can be confirmed only while that is shown (ask-check.js); a check
// that failed can be tried again (`retry`, its button's text).
import "./markup.js"; // the sheets, before this looks for its own
import { clearText, setText } from "../i18n/text.js";
import { $ } from "../lib/dom.js";
import { watchName } from "./ask-check.js";
import { explain } from "./explain.js";

const dialog = $("ask");
const show = (element, text) => (text ? setText(element, ...text) : clearText(element));

// While an action runs it cannot be cancelled: the hub carries it out anyway, and a question
// closed meanwhile lost its outcome (an added PC with no steps shown, the list not reloaded).
let busy = false;
let unknown = false; // what the name typed would mean is not shown
function setBusy(on) {
  busy = on;
  $("ask-ok").disabled = on || unknown;
  $("ask-cancel").disabled = on;
}
function setUnknown(on) {
  unknown = on;
  $("ask-note").classList.toggle("stale", on);
  setBusy(busy);
}
$("ask-cancel").onclick = () => dialog.close();
dialog.addEventListener("cancel", (event) => busy && event.preventDefault());

// The question on show. The one dialog serves them in turn, so an earlier one never closes or
// changes the next (Chrome may still close a dialog on a second Esc).
let current = null;

function fill({ title, text, value, confirm, retry, danger = false, label = ["manage.name"], maxLength = 64 }) {
  show($("ask-title"), title);
  show($("ask-text"), text);
  $("ask-field").hidden = value === undefined;
  show($("ask-label"), label);
  Object.assign($("ask-input"), { value: value ?? "", maxLength });
  show($("ask-ok"), confirm);
  $("ask-ok").classList.toggle("danger", danger);
  show($("ask-retry"), retry);
  $("ask-retry").hidden = true;
  clearText($("ask-error"));
  $("ask-note").replaceChildren();
  setUnknown(false);
}

/** Resolves true once `action` has succeeded, false when cancelled.
 *  With a `value` the dialog asks for a name, starting from that value, all of it selected or the
 *  part `select` ([start, end]) names.
 *  `check(name, signal)` resolves to {note, confirm}: the elements that say what the name would
 *  mean and the button's text for it; `action` gets that answer after the name. */
export function ask(question) {
  const asked = (current = {});
  const mine = () => current === asked;
  const input = $("ask-input"), error = $("ask-error");
  const showFailure = (failure) => show(error, (question.explain ?? explain)(failure));
  let answer = null, watch = null;
  function onCheck(state) {
    answer = state.answer ?? null;
    if (state.typed) clearText(error);
    if (!state.pending) {
      $("ask-note").replaceChildren(...(answer?.note ?? []));
      show($("ask-ok"), answer?.confirm ?? question.confirm);
    }
    if (state.empty) show(error, ["manage.nameNeeded"]);
    if (state.failure) showFailure(state.failure);
    $("ask-retry").hidden = !state.failure;
    setUnknown(!answer);
  }
  setBusy(false);
  fill(question);
  return new Promise((resolve) => {
    let running = false;
    dialog.querySelector("form").onsubmit = async (event) => {
      event.preventDefault();
      const name = input.value.trim();
      if (!$("ask-field").hidden && !name) return show(error, ["manage.nameNeeded"]);
      if (watch && !answer) return;
      running = true;
      setBusy(true);
      clearText(error);
      try {
        await question.action(name, answer);
        resolve(true);
        if (mine()) dialog.close();
      } catch (failure) {
        if (!mine() || !dialog.open) return resolve(false);
        showFailure(failure);
        watch?.again(); // what it would mean may be what changed
      } finally {
        running = false;
        if (mine()) setBusy(false);
      }
    };
    dialog.addEventListener("close", () => { watch?.stop(); running || resolve(false); }, { once: true });
    dialog.showModal();
    if (question.check) watch = watchName(input, question.check, onCheck);
    $("ask-retry").onclick = () => {
      clearText(error);
      watch.again();
      input.focus(); // the button is gone while the check runs
    };
    if (!$("ask-field").hidden) input.setSelectionRange(...(question.select ?? [0, input.value.length]));
  });
}
